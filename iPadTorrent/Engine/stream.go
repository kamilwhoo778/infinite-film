package main

import "C"

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/anacrolix/torrent"
)

// The player reads torrent files over HTTP from this device only (127.0.0.1).
// Reads block until the needed pieces arrive, and those pieces download first.
var streaming struct {
	listener net.Listener
	base     string
	token    string
	paths    map[string]string // "id/index" -> location on disk
}

var videoTypes = map[string]string{
	".mkv": "video/x-matroska", ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime",
	".avi": "video/x-msvideo", ".webm": "video/webm", ".ts": "video/mp2t", ".m2ts": "video/mp2t",
}

// serveStreams starts the local server, or restarts it if iPadOS closed the socket. State must be locked.
func serveStreams() error {
	if streaming.listener != nil {
		conn, err := net.DialTimeout("tcp", streaming.listener.Addr().String(), time.Second)
		if err == nil {
			_ = conn.Close()
			return nil
		}
		_ = streaming.listener.Close()
		streaming.listener = nil
	}
	if streaming.token == "" {
		secret := make([]byte, 16)
		if _, err := rand.Read(secret); err != nil {
			return err
		}
		streaming.token = hex.EncodeToString(secret)
		streaming.paths = make(map[string]string)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	streaming.listener = listener
	streaming.base = "http://" + listener.Addr().String()
	server := &http.Server{Handler: http.HandlerFunc(serveStream), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = server.Serve(listener) }()
	return nil
}

type contextReader struct {
	torrent.Reader
	ctx context.Context
}

func (r contextReader) Read(p []byte) (int, error) { return r.Reader.ReadContext(r.ctx, p) }

func serveStream(w http.ResponseWriter, r *http.Request) {
	parts := strings.SplitN(strings.TrimPrefix(r.URL.Path, "/"), "/", 5)
	if len(parts) != 5 || parts[0] != "s" || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
		http.NotFound(w, r)
		return
	}
	id := parts[2]
	index, err := strconv.Atoi(parts[3])
	state.Lock()
	if err != nil || parts[1] != streaming.token {
		state.Unlock()
		http.NotFound(w, r)
		return
	}
	location := streaming.paths[id+"/"+parts[3]]
	_, finished := state.finished[id]
	item := state.jobs[id]
	var file *torrent.File
	if item != nil && item.t.Info() != nil && index >= 0 && index < len(item.t.Files()) {
		file = item.t.Files()[index]
		item.streams++
	}
	state.Unlock()

	name := path.Base(parts[4])
	if kind := videoTypes[strings.ToLower(path.Ext(name))]; kind != "" {
		w.Header().Set("Content-Type", kind)
	} else {
		w.Header().Set("Content-Type", "application/octet-stream")
	}
	if file == nil {
		if location == "" || !finished {
			http.NotFound(w, r)
			return
		}
		disk, err := os.Open(location)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer disk.Close()
		http.ServeContent(w, r, name, time.Time{}, disk)
		return
	}
	defer func() {
		state.Lock()
		item.streams--
		item.streamed = time.Now()
		state.Unlock()
	}()
	reader := file.NewReader()
	defer reader.Close()
	reader.SetResponsive()
	reader.SetReadahead(min(64<<20, max(16<<20, file.Length()/40)))
	http.ServeContent(w, r, name, time.Time{}, io.ReadSeeker(contextReader{reader, r.Context()}))
}

// streamFile makes sure the file is selected and returns its local address, or "" when not ready.
func streamFile(id string, index int) string {
	state.Lock()
	defer state.Unlock()
	item := state.jobs[id]
	if item == nil || item.t.Info() == nil {
		return ""
	}
	files := item.t.Files()
	if index < 0 || index >= len(files) || serveStreams() != nil {
		return ""
	}
	resolveSelection(item)
	if !item.applied || !item.selected[index] {
		if item.selected == nil {
			item.selected = make(map[int]bool)
		}
		item.selected[index] = true
		item.wantAll = false
		applySelection(item)
	}
	file := files[index]
	// Containers keep their index at the start or the end, so fetch both ends first.
	if size := item.t.Info().PieceLength; size > 0 && file.Length() > 0 {
		first, last := file.Offset()/size, (file.Offset()+file.Length()-1)/size
		for _, piece := range []int64{first, first + 1, last - 1, last} {
			if piece >= first && piece <= last {
				item.t.Piece(int(piece)).SetPriority(torrent.PiecePriorityNow)
			}
		}
	}
	item.streamed = time.Now()
	hash := item.t.InfoHash()
	if folder, ok := rootFolder(); ok {
		streaming.paths[fmt.Sprintf("%s/%d", id, index)] = filepath.Join(folder, hex.EncodeToString(hash[:]), filepath.FromSlash(file.Path()))
	}
	return fmt.Sprintf("%s/s/%s/%s/%d/%s", streaming.base, streaming.token, url.PathEscape(id), index, url.PathEscape(path.Base(file.Path())))
}

func rootFolder() (string, bool) { return state.root, state.root != "" }

type bufferState struct {
	Ready  int64 // bytes available without a gap from the playback position
	Done   int64
	Length int64
	Down   float64
	Peers  int
	Live   bool
}

func streamBuffer(id string, index int, position float64) bufferState {
	state.Lock()
	defer state.Unlock()
	item := state.jobs[id]
	if item == nil || item.t.Info() == nil || index < 0 || index >= len(item.t.Files()) {
		return bufferState{}
	}
	file := item.t.Files()[index]
	value := bufferState{Done: file.BytesCompleted(), Length: file.Length(), Down: item.known.Down, Peers: item.known.Peers, Live: true}
	from := int64(position * float64(file.Length()))
	var offset int64
	for _, piece := range file.State() {
		end := offset + piece.Bytes
		if end > from {
			if !piece.Complete {
				break
			}
			value.Ready = end - from
		}
		offset = end
	}
	return value
}

//export StreamFile
func StreamFile(id *C.char, index C.int) *C.char {
	return makeCStringValue(streamFile(C.GoString(id), int(index)))
}

//export StreamBuffer
func StreamBuffer(id *C.char, index C.int, position C.double) *C.char {
	return makeCStringValue(streamBuffer(C.GoString(id), int(index), float64(position)))
}

func makeCStringValue(value any) *C.char { return (*C.char)(makeCString(value)) }
