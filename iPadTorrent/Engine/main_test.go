package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/anacrolix/torrent"
	"github.com/anacrolix/torrent/bencode"
	"github.com/anacrolix/torrent/metainfo"
)

func TestDownloadsFromLocalSeed(t *testing.T) {
	seedDir := t.TempDir()
	payload := bytes.Repeat([]byte("PadTorrent integration test\n"), 6000)
	if err := os.WriteFile(filepath.Join(seedDir, "demo.txt"), payload, 0600); err != nil {
		t.Fatal(err)
	}
	info := metainfo.Info{PieceLength: 32768}
	if err := info.BuildFromFilePath(filepath.Join(seedDir, "demo.txt")); err != nil {
		t.Fatal(err)
	}
	raw, err := bencode.Marshal(info)
	if err != nil {
		t.Fatal(err)
	}
	mi := metainfo.MetaInfo{InfoBytes: raw}
	cfg := torrent.NewDefaultClientConfig()
	cfg.DataDir, cfg.Seed, cfg.NoDHT = seedDir, true, true
	cfg.DisableWebtorrent, cfg.NoDefaultPortForwarding, cfg.DisableTrackers = true, true, true
	cfg.ListenPort = 0
	seeder, err := torrent.NewClient(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer seeder.Close()
	seed, err := seeder.AddTorrent(&mi)
	if err != nil {
		t.Fatal(err)
	}
	if !seed.Seeding() {
		seed.VerifyData()
	}
	var serialized bytes.Buffer
	if err := mi.Write(&serialized); err != nil {
		t.Fatal(err)
	}
	attempts := []struct {
		label, source string
		magnet        bool
	}{
		{"file", base64.StdEncoding.EncodeToString(serialized.Bytes()), false},
		{"magnet", mi.Magnet(nil, &info).String(), true},
	}
	for _, attempt := range attempts {
		t.Run(attempt.label, func(t *testing.T) {
			dir := t.TempDir()
			initial := startJob(attempt.label, attempt.source, attempt.magnet, dir, false, 512, 0, "*")
			if initial.Phase == "error" {
				t.Fatal(initial.Message)
			}
			defer func() { state.Lock(); dropJob(attempt.label); state.Unlock() }()
			state.Lock()
			active := state.jobs[attempt.label].t
			state.Unlock()
			active.AddClientPeer(seeder)
			for deadline := time.Now().Add(15 * time.Second); time.Now().Before(deadline); {
				results := jobStatuses()
				var result status
				for _, v := range results {
					if v.ID == attempt.label {
						result = v
					}
				}
				if result.Phase == "complete" {
					got, err := os.ReadFile(filepath.Join(dir, result.Folder, "demo.txt"))
					if err != nil || !bytes.Equal(payload, got) {
						t.Fatalf("download mismatch: %v", err)
					}
					return
				}
				time.Sleep(100 * time.Millisecond)
			}
			t.Fatalf("timed out: %+v", jobStatuses())
		})
	}
}

func TestParallelQueueAndConnectedSeeds(t *testing.T) {
	directory := t.TempDir()
	peerCfg := torrent.NewDefaultClientConfig()
	peerCfg.DataDir, peerCfg.NoDHT, peerCfg.Seed = directory, true, true
	peerCfg.NoDefaultPortForwarding, peerCfg.DisableWebtorrent = true, true
	peerCfg.ListenPort = 0
	peer, err := torrent.NewClient(peerCfg)
	if err != nil {
		t.Fatal(err)
	}
	defer peer.Close()
	target := t.TempDir()
	content := bytes.Repeat([]byte{0x71, 0x24, 0x17, 0x55}, 128*1024)
	for _, id := range []string{"A", "B"} {
		filename := filepath.Join(directory, id+".txt")
		if err := os.WriteFile(filename, content, 0600); err != nil {
			t.Fatal(err)
		}
		info := metainfo.Info{PieceLength: 32768}
		if err := info.BuildFromFilePath(filename); err != nil {
			t.Fatal(err)
		}
		data, err := bencode.Marshal(info)
		if err != nil {
			t.Fatal(err)
		}
		mi := metainfo.MetaInfo{InfoBytes: data}
		torrent, err := peer.AddTorrent(&mi)
		if err != nil {
			t.Fatal(err)
		}
		torrent.VerifyData()
		first := startJob(id, mi.Magnet(nil, &info).String(), true, target, false, 512, 256, "*")
		if first.Phase == "error" {
			t.Fatal(first.Message)
		}
		defer func() { state.Lock(); dropJob(id); state.Unlock() }()
		state.Lock()
		job := state.jobs[id]
		state.Unlock()
		job.t.AddClientPeer(peer)
	}
	complete, seenSeed := 0, false
	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); {
		complete = 0
		for _, value := range jobStatuses() {
			if value.ID != "A" && value.ID != "B" {
				continue
			}
			if value.Seeds > 0 {
				seenSeed = true
			}
			if value.Phase == "complete" {
				complete++
				output, err := os.ReadFile(filepath.Join(target, value.Folder, value.ID+".txt"))
				if err != nil || !bytes.Equal(output, content) {
					t.Fatal("parallel download mismatch", err)
				}
			}
		}
		if complete == 2 && seenSeed {
			return
		}
		time.Sleep(80 * time.Millisecond)
	}
	t.Fatalf("parallel download failed: completed %d, saw seed %v", complete, seenSeed)
}

func TestFileSelection(t *testing.T) {
	seedRoot := t.TempDir()
	folder := filepath.Join(seedRoot, "Pack")
	if err := os.MkdirAll(filepath.Join(folder, "Extras"), 0700); err != nil {
		t.Fatal(err)
	}
	wanted := bytes.Repeat([]byte("wanted file content\n"), 9000)
	skipped := bytes.Repeat([]byte("skipped file content\n"), 9000)
	if err := os.WriteFile(filepath.Join(folder, "Movie.mkv"), wanted, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(folder, "Extras", "Bonus.mkv"), skipped, 0600); err != nil {
		t.Fatal(err)
	}
	info := metainfo.Info{PieceLength: 16384}
	if err := info.BuildFromFilePath(folder); err != nil {
		t.Fatal(err)
	}
	raw, err := bencode.Marshal(info)
	if err != nil {
		t.Fatal(err)
	}
	mi := metainfo.MetaInfo{InfoBytes: raw}
	cfg := torrent.NewDefaultClientConfig()
	cfg.DataDir, cfg.Seed, cfg.NoDHT = seedRoot, true, true
	cfg.DisableWebtorrent, cfg.NoDefaultPortForwarding, cfg.DisableTrackers = true, true, true
	cfg.ListenPort = 0
	seeder, err := torrent.NewClient(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer seeder.Close()
	seed, err := seeder.AddTorrent(&mi)
	if err != nil {
		t.Fatal(err)
	}
	seed.VerifyData()
	dir := t.TempDir()
	first := startJob("pick", mi.Magnet(nil, &info).String(), true, dir, false, 0, 0, "")
	if first.Phase == "error" {
		t.Fatal(first.Message)
	}
	defer func() { state.Lock(); dropJob("pick"); state.Unlock() }()
	state.Lock()
	state.jobs["pick"].t.AddClientPeer(seeder)
	state.Unlock()
	var files []fileEntry
	for deadline := time.Now().Add(15 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		for _, value := range jobStatuses() {
			if value.ID == "pick" && value.Phase == "select" {
				files = jobFiles("pick")
			}
		}
		if len(files) > 0 {
			break
		}
	}
	if len(files) != 2 {
		t.Fatalf("expected 2 files waiting for selection, got %+v", files)
	}
	movie := -1
	for _, file := range files {
		if strings.HasSuffix(file.Path, "Movie.mkv") {
			movie = file.Index
		}
	}
	if movie < 0 || !selectFiles("pick", fmt.Sprintf("[%d]", movie)) {
		t.Fatalf("could not select the movie: %+v", files)
	}
	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		for _, value := range jobStatuses() {
			if value.ID != "pick" || value.Phase != "complete" {
				continue
			}
			if value.Chosen != 1 || value.Total != int64(len(wanted)) {
				t.Fatalf("unexpected totals: %+v", value)
			}
			got, err := os.ReadFile(filepath.Join(dir, value.Folder, "Pack", "Movie.mkv"))
			if err != nil || !bytes.Equal(got, wanted) {
				t.Fatalf("selected file mismatch: %v", err)
			}
			return
		}
	}
	t.Fatalf("selective download timed out: %+v", jobStatuses())
}

func TestStreamsWhileDownloading(t *testing.T) {
	seedRoot := t.TempDir()
	folder := filepath.Join(seedRoot, "Show")
	if err := os.MkdirAll(folder, 0700); err != nil {
		t.Fatal(err)
	}
	movie := make([]byte, 3<<20)
	for i := range movie {
		movie[i] = byte(i * 7 / 3)
	}
	for name, data := range map[string][]byte{"Movie.mkv": movie, "Other.mkv": movie[:1<<20]} {
		if err := os.WriteFile(filepath.Join(folder, name), data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	info := metainfo.Info{PieceLength: 65536}
	if err := info.BuildFromFilePath(folder); err != nil {
		t.Fatal(err)
	}
	raw, err := bencode.Marshal(info)
	if err != nil {
		t.Fatal(err)
	}
	mi := metainfo.MetaInfo{InfoBytes: raw}
	cfg := torrent.NewDefaultClientConfig()
	cfg.DataDir, cfg.Seed, cfg.NoDHT = seedRoot, true, true
	cfg.DisableWebtorrent, cfg.NoDefaultPortForwarding, cfg.DisableTrackers = true, true, true
	cfg.ListenPort = 0
	seeder, err := torrent.NewClient(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer seeder.Close()
	seed, err := seeder.AddTorrent(&mi)
	if err != nil {
		t.Fatal(err)
	}
	seed.VerifyData()
	first := startJob("stream", mi.Magnet(nil, &info).String(), true, t.TempDir(), false, 0, 0, "")
	if first.Phase == "error" {
		t.Fatal(first.Message)
	}
	defer func() { state.Lock(); dropJob("stream"); state.Unlock() }()
	state.Lock()
	state.jobs["stream"].t.AddClientPeer(seeder)
	state.Unlock()
	link := ""
	for deadline := time.Now().Add(15 * time.Second); link == "" && time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		for _, file := range jobFiles("stream") {
			if strings.HasSuffix(file.Path, "Movie.mkv") {
				link = streamFile("stream", file.Index)
			}
		}
	}
	if link == "" {
		t.Fatal("no stream address")
	}
	get := func(header string) (int, []byte) {
		request, _ := http.NewRequest("GET", link, nil)
		if header != "" {
			request.Header.Set("Range", header)
		}
		response, err := (&http.Client{Timeout: 20 * time.Second}).Do(request)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		data, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		return response.StatusCode, data
	}
	if code, data := get("bytes=2000000-2099999"); code != 206 || !bytes.Equal(data, movie[2000000:2100000]) {
		t.Fatalf("seek returned %d with %d bytes", code, len(data))
	}
	if code, data := get(""); code != 200 || !bytes.Equal(data, movie) {
		t.Fatalf("full read returned %d with %d bytes", code, len(data))
	}
	// The torrent finishes while the player is open and must keep playing.
	done := false
	for deadline := time.Now().Add(15 * time.Second); !done && time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		for _, value := range jobStatuses() {
			done = done || value.Phase == "complete"
		}
	}
	if !done {
		t.Fatal("streamed file never completed")
	}
	state.Lock()
	dropJob("stream")
	state.Unlock()
	if code, data := get("bytes=100-199"); code != 206 || !bytes.Equal(data, movie[100:200]) {
		t.Fatalf("after completion: %d with %d bytes", code, len(data))
	}
	response, err := http.Get(link[:strings.Index(link, "/s/")] + "/s/wrong/stream/0/x.mkv")
	if err != nil || response.StatusCode != 404 {
		t.Fatalf("a wrong token must be refused: %v", err)
	}
	response.Body.Close()
}
