package main

// #include <stdlib.h>
import "C"

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"unsafe"

	"github.com/anacrolix/torrent"
	"github.com/anacrolix/torrent/metainfo"
	"github.com/anacrolix/torrent/storage"
	"golang.org/x/time/rate"
)

const maxTorrentSize = 4 << 20

type guardedStorage struct{ storage.ClientImplCloser }

func (s guardedStorage) OpenTorrent(ctx context.Context, info *metainfo.Info, hash metainfo.Hash) (storage.TorrentImpl, error) {
	files := info.UpvertedFiles()
	if len(files) == 0 || len(files) > 20000 || !safeName(info.BestName()) {
		return storage.TorrentImpl{}, errors.New("Invalid torrent file list or title")
	}
	names := make(map[string]bool)
	for _, file := range files {
		path := file.BestPath()
		for _, name := range path {
			if !safeName(name) {
				return storage.TorrentImpl{}, errors.New("Unsafe torrent file path")
			}
		}
		folded := strings.ToLower(strings.Join(path, "/"))
		if names[folded] || file.Length < 0 {
			return storage.TorrentImpl{}, errors.New("Invalid or duplicate torrent file")
		}
		names[folded] = true
	}
	return s.ClientImplCloser.OpenTorrent(ctx, info, hash)
}
func safeName(s string) bool {
	return s != "" && s != "." && s != ".." && len(s) <= 255 && !strings.ContainsAny(s, "/\\\x00")
}

func makeSpec(raw string, magnet bool) (*torrent.TorrentSpec, error) {
	if magnet {
		parsed, err := url.Parse(raw)
		if err != nil || !strings.EqualFold(parsed.Scheme, "magnet") || len(raw) > 32000 {
			return nil, errors.New("Paste a valid magnet link")
		}
		parsed.Scheme = "magnet"
		return torrent.TorrentSpecFromMagnetUri(parsed.String())
	}
	data, err := base64.StdEncoding.DecodeString(raw)
	if err != nil || len(data) == 0 || len(data) > maxTorrentSize {
		return nil, errors.New("Invalid .torrent file or larger than 4 MB")
	}
	info, err := metainfo.Load(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	return torrent.TorrentSpecFromMetaInfoErr(info)
}

type job struct {
	t          *torrent.Torrent
	seed       bool
	known      status
	sampled    time.Time
	downloaded int64
	uploaded   int64
	// selected holds the file indexes the user wants. nil means the user
	// has not chosen yet, so the transfer waits in the "select" phase.
	selected map[int]bool
	wantAll  bool
	applied  bool
	// streams counts open player connections, streamed is when one was last open.
	// A finished torrent stays loaded while a player still reads from it.
	streams  int
	streamed time.Time
}
type status struct {
	ID       string
	Phase    string
	Name     string
	Done     int64
	Total    int64
	Peers    int
	Seeds    int
	Known    int
	Pending  int
	Down     float64
	Up       float64
	Uploaded int64
	Folder   string
	Message  string
	Files    int
	Chosen   int
}
type fileEntry struct {
	Index    int
	Path     string
	Length   int64
	Done     int64
	Selected bool
}

var state struct {
	sync.Mutex
	client           *torrent.Client
	root             string
	store            guardedStorage
	jobs             map[string]*job
	upload, download *rate.Limiter
	finished         map[string]status
}

func makeClient(root string) error {
	if state.client != nil {
		return nil
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return err
	}
	store := guardedStorage{storage.NewFileOpts(storage.NewFileClientOpts{
		ClientBaseDir: root,
		TorrentDirMaker: func(base string, _ *metainfo.Info, hash metainfo.Hash) string {
			return filepath.Join(base, hex.EncodeToString(hash[:]))
		},
	})}
	cfg := torrent.NewDefaultClientConfig()
	cfg.DataDir, cfg.DefaultStorage = root, store
	cfg.ListenPort = 0
	cfg.NoDefaultPortForwarding, cfg.DisableWebtorrent = true, true
	cfg.Seed = true
	cfg.EstablishedConnsPerTorrent = 70
	cfg.HalfOpenConnsPerTorrent = 36
	cfg.TotalHalfOpenConns = 95
	cfg.MaxUnverifiedBytes = 48 << 20
	if state.upload == nil {
		state.upload = rate.NewLimiter(rate.Limit(512<<10), 128<<10)
		state.download = rate.NewLimiter(rate.Inf, 256<<10)
	}
	cfg.UploadRateLimiter, cfg.DownloadRateLimiter = state.upload, state.download
	client, err := torrent.NewClient(cfg)
	if err != nil {
		_ = store.Close()
		return err
	}
	state.client, state.store, state.root = client, store, root
	state.jobs = make(map[string]*job)
	return nil
}
func dropJob(id string) {
	if item := state.jobs[id]; item != nil {
		item.t.Drop()
		delete(state.jobs, id)
	}
	if len(state.jobs) == 0 && state.client != nil {
		state.client.Close()
		_ = state.store.Close()
		state.client = nil
	}
}
func makeCString(value any) *C.char {
	data, _ := json.Marshal(value)
	return C.CString(string(data))
}
func applyLimits(up, down int) {
	set := func(l *rate.Limiter, kib int) {
		if kib <= 0 {
			l.SetLimit(rate.Inf)
			return
		}
		l.SetLimit(rate.Limit(float64(kib) * 1024))
	}
	set(state.upload, up)
	set(state.download, down)
}

// parseSelection turns the selection argument into a set of file indexes.
// "" means "ask the user", "*" means every file, otherwise a JSON array.
func parseSelection(raw string) (map[int]bool, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, false
	}
	if raw == "*" {
		return nil, true
	}
	var list []int
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		return nil, true
	}
	set := make(map[int]bool, len(list))
	for _, index := range list {
		if index >= 0 {
			set[index] = true
		}
	}
	return set, true
}

// resolveSelection applies a decided selection once metadata is known. Must run with state locked.
func resolveSelection(item *job) {
	if item.applied || item.t.Info() == nil {
		return
	}
	if item.wantAll && item.selected == nil {
		item.selected = make(map[int]bool)
		for index := range item.t.Files() {
			item.selected[index] = true
		}
	}
	if item.selected != nil {
		applySelection(item)
	}
}

// applySelection sets file priorities. Must run with state locked and info available.
func applySelection(item *job) {
	files := item.t.Files()
	if item.selected == nil {
		return
	}
	for index, file := range files {
		if item.selected[index] {
			file.Download()
		} else {
			file.Cancel()
		}
	}
	item.applied = true
	item.t.AllowDataDownload()
}

//export StartJob
func StartJob(id, source *C.char, magnet C.int, directory *C.char, seed, up, down C.int, selection *C.char) *C.char {
	return makeCString(startJob(C.GoString(id), C.GoString(source), magnet != 0, C.GoString(directory), seed != 0, int(up), int(down), C.GoString(selection)))
}
func startJob(id, source string, magnet bool, root string, seed bool, up, down int, selection string) status {
	state.Lock()
	defer state.Unlock()
	failure := func(err error) status { return status{ID: id, Phase: "error", Message: err.Error()} }
	if len(state.jobs) >= 12 {
		return failure(errors.New("Pause a transfer before starting another."))
	}
	if item := state.jobs[id]; item != nil {
		// Still loaded because a player reads from it: only the selection can change.
		if chosen, decided := parseSelection(selection); decided && chosen != nil {
			item.selected, item.wantAll = chosen, false
			if item.t.Info() != nil {
				applySelection(item)
			}
		}
		delete(state.finished, id)
		return sample(id, item, time.Now())
	}
	delete(state.finished, id)
	spec, err := makeSpec(source, magnet)
	if err != nil {
		return failure(err)
	}
	if err = makeClient(root); err != nil {
		return failure(err)
	}
	applyLimits(up, down)
	spec.DisallowDataDownload = true
	hash := spec.InfoHash
	if hash == (metainfo.Hash{}) {
		full := spec.InfoHashV2.UnwrapOrZeroValue()
		hash = *full.ToShort()
	}
	if _, ok := state.client.Torrent(hash); ok {
		return failure(errors.New("This torrent is already active."))
	}
	t, added, err := state.client.AddTorrentSpec(spec)
	if err != nil {
		dropJob(id)
		return failure(err)
	}
	if !added {
		t.AllowDataDownload()
		return failure(errors.New("This torrent is already active."))
	}
	stamp := status{ID: id, Phase: "metadata", Name: t.Name()}
	entry := &job{t: t, seed: seed, sampled: time.Now(), known: stamp}
	chosen, decided := parseSelection(selection)
	if decided {
		entry.selected = chosen
		entry.wantAll = chosen == nil
	}
	state.jobs[id] = entry
	go func() {
		select {
		case <-t.GotInfo():
			state.Lock()
			defer state.Unlock()
			if state.jobs[id] == entry {
				resolveSelection(entry)
			}
		case <-t.Closed():
		}
	}()
	return stamp
}

func selectedProgress(item *job) (done, total int64, chosen int) {
	files := item.t.Files()
	all := item.selected != nil && len(item.selected) >= len(files)
	if all {
		for index := range files {
			if !item.selected[index] {
				all = false
				break
			}
		}
	}
	if all {
		return item.t.BytesCompleted(), item.t.Length(), len(files)
	}
	for index, file := range files {
		if item.selected[index] {
			chosen++
			total += file.Length()
			done += file.BytesCompleted()
		}
	}
	return done, total, chosen
}

func sample(id string, item *job, now time.Time) status {
	stats := item.t.Stats()
	value := item.known
	value.Name = item.t.Name()
	value.Peers = stats.ActivePeers
	value.Seeds = stats.ConnectedSeeders
	value.Known = stats.TotalPeers
	value.Pending = stats.PendingPeers
	received, sent := stats.BytesReadUsefulData.Int64(), stats.BytesWrittenData.Int64()
	elapsed := now.Sub(item.sampled).Seconds()
	if elapsed >= 0.25 {
		smooth := func(old, new float64) float64 {
			if new <= 0 && old < 1024 {
				return 0
			}
			if old <= 0 {
				return new
			}
			return 0.35*old + 0.65*new
		}
		value.Down = smooth(value.Down, float64(received-item.downloaded)/elapsed)
		value.Up = smooth(value.Up, float64(sent-item.uploaded)/elapsed)
		item.sampled, item.downloaded, item.uploaded = now, received, sent
	}
	value.Uploaded = sent
	if item.t.Info() != nil {
		resolveSelection(item)
		hash := item.t.InfoHash()
		value.Folder = hex.EncodeToString(hash[:])
		value.Files = len(item.t.Files())
		if item.selected == nil || !item.applied {
			value.Phase = "select"
			value.Done, value.Total, value.Chosen = 0, item.t.Length(), 0
			value.Down = 0
		} else {
			value.Phase = "download"
			value.Done, value.Total, value.Chosen = selectedProgress(item)
			if value.Chosen > 0 && value.Total >= 0 && value.Done >= value.Total {
				if item.seed {
					value.Phase = "seeding"
				} else {
					value.Phase = "complete"
				}
				value.Down = 0
			} else if value.Chosen == 0 {
				value.Phase = "complete"
				value.Down = 0
			}
		}
	}
	item.known = value
	return value
}
func jobStatuses() []status {
	state.Lock()
	defer state.Unlock()
	values := make([]status, 0, len(state.jobs)+len(state.finished))
	for id, value := range state.finished {
		if state.jobs[id] == nil {
			values = append(values, value)
		}
	}
	now := time.Now()
	for id, item := range state.jobs {
		value := sample(id, item, now)
		values = append(values, value)
		if value.Phase == "complete" {
			if state.finished == nil {
				state.finished = make(map[string]status)
			}
			state.finished[id] = value
			if item.streams == 0 && now.Sub(item.streamed) > 30*time.Second {
				dropJob(id)
			}
		}
	}
	return values
}

//export JobStatuses
func JobStatuses() *C.char { return makeCString(jobStatuses()) }

func jobFiles(id string) []fileEntry {
	state.Lock()
	defer state.Unlock()
	item := state.jobs[id]
	if item == nil || item.t.Info() == nil {
		return []fileEntry{}
	}
	files := item.t.Files()
	list := make([]fileEntry, 0, len(files))
	for index, file := range files {
		entry := fileEntry{Index: index, Path: file.Path(), Length: file.Length()}
		if item.selected != nil {
			entry.Selected = item.selected[index]
			if entry.Selected {
				entry.Done = file.BytesCompleted()
			}
		} else {
			entry.Selected = true
		}
		list = append(list, entry)
	}
	return list
}

//export JobFiles
func JobFiles(id *C.char) *C.char { return makeCString(jobFiles(C.GoString(id))) }

func selectFiles(id, selection string) bool {
	state.Lock()
	defer state.Unlock()
	item := state.jobs[id]
	if item == nil {
		return false
	}
	chosen, decided := parseSelection(selection)
	if !decided {
		return false
	}
	if chosen == nil {
		if item.t.Info() == nil {
			item.selected, item.wantAll = nil, true
			return true
		}
		chosen = make(map[int]bool)
		for index := range item.t.Files() {
			chosen[index] = true
		}
	}
	item.selected = chosen
	item.wantAll = false
	if item.t.Info() != nil {
		applySelection(item)
	}
	return true
}

//export SelectFiles
func SelectFiles(id, selection *C.char) C.int {
	if selectFiles(C.GoString(id), C.GoString(selection)) {
		return 1
	}
	return 0
}

//export PauseJob
func PauseJob(id *C.char) {
	state.Lock()
	defer state.Unlock()
	key := C.GoString(id)
	delete(state.finished, key)
	dropJob(key)
}

//export ChangeLimits
func ChangeLimits(up, down C.int) {
	state.Lock()
	defer state.Unlock()
	if state.client != nil {
		applyLimits(int(up), int(down))
	}
}

//export FreeDownloadResponse
func FreeDownloadResponse(value *C.char) { C.free(unsafe.Pointer(value)) }
func main()                              {}
