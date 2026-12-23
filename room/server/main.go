// Command room serves the Marble3 multiplayer room: the page, the world's description, and the
// WebSocket behind which one Bullet world is simulated for everyone connected.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"log"
	"mime"
	"net/http"
	"os"
	"os/signal"
	"path"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"golang.org/x/crypto/acme/autocert"

	"marble3.dev/room/physics"
	"marble3.dev/room/room"
)

// release names the build; the deploy script sets it and checks /healthz for it.
var release = "dev"

func main() {
	addr := flag.String("addr", "127.0.0.1:8787", "plain HTTP address: the whole service in development, the health check on the host")
	domain := flag.String("domain", "", "also serve HTTPS for this host name on :443, with a Let's Encrypt certificate, and redirect :80 to it")
	certs := flag.String("certs", "certs", "directory the certificate is kept in")
	web := flag.String("web", "../web/dist", "directory of the built page")
	var cfg room.Config
	flag.IntVar(&cfg.TickRate, "tick", 60, "physics steps per second")
	flag.IntVar(&cfg.SnapshotRate, "snap", 20, "snapshots per second")
	flag.IntVar(&cfg.MaxPlayers, "players", 8, "player slots")
	flag.IntVar(&cfg.MaxPerIP, "per-ip", 4, "connections one address may hold")
	flag.DurationVar(&cfg.IdleTimeout, "idle", 15*time.Minute, "disconnect a player that has not moved for this long")
	flag.BoolVar(&cfg.AnyOrigin, "any-origin", false, "accept a WebSocket from a page served elsewhere (development)")
	flag.Parse()

	world, err := room.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	started := time.Now()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	loopDone := make(chan struct{})
	go func() {
		world.Run(ctx)
		close(loopDone)
	}()

	mux := http.NewServeMux()
	mux.Handle("GET /ws", world)
	mux.HandleFunc("GET /world.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(world.DescriptionJSON())
	})
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{"ok": true, "release": release, "uptimeSeconds": time.Since(started).Seconds()})
	})
	mux.HandleFunc("GET /stats", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, struct {
			Release string `json:"release"`
			room.Report
		}{release, world.Report()})
	})
	files := http.FileServer(http.Dir(*web))
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "no-cache")
			files.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable") // Vite names them by content
		// The release ships each asset gzipped beside itself: the engine and Bullet are 2.8 MB plain, 0.8 MB so.
		packed := filepath.Join(*web, filepath.FromSlash(path.Clean(r.URL.Path))+".gz")
		if _, err := os.Stat(packed); err == nil && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			w.Header().Set("Content-Encoding", "gzip")
			w.Header().Set("Content-Type", mime.TypeByExtension(path.Ext(r.URL.Path)))
			w.Header().Set("Vary", "Accept-Encoding")
			http.ServeFile(w, r, packed)
			return
		}
		files.ServeHTTP(w, r)
	})
	handler := secure(mux, *domain)

	servers := []*http.Server{{Addr: *addr, Handler: handler}}
	if *domain != "" {
		// Certificates come from Let's Encrypt, whose subscriber agreement this accepts.
		manager := &autocert.Manager{Prompt: autocert.AcceptTOS, HostPolicy: autocert.HostWhitelist(*domain), Cache: autocert.DirCache(*certs)}
		servers = append(servers,
			&http.Server{Addr: ":443", Handler: handler, TLSConfig: manager.TLSConfig()},
			&http.Server{Addr: ":80", Handler: manager.HTTPHandler(nil)})
	}
	for _, s := range servers {
		s.ReadHeaderTimeout = 5 * time.Second
		s.IdleTimeout = time.Minute
		s.MaxHeaderBytes = 16 << 10
		go func() {
			var err error
			if s.TLSConfig != nil {
				err = s.ListenAndServeTLS("", "")
			} else {
				err = s.ListenAndServe()
			}
			if !errors.Is(err, http.ErrServerClosed) {
				log.Fatalf("%s: %v", s.Addr, err)
			}
		}()
	}
	log.Printf("room %s: Bullet %s, %d Hz physics, %d Hz snapshots, %d slots, on %s %s", release, physics.BulletVersion(),
		cfg.TickRate, cfg.SnapshotRate, cfg.MaxPlayers, *addr, *domain)

	<-ctx.Done()
	<-loopDone // the players have been told the room is restarting
	shutdown, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for _, s := range servers {
		s.Shutdown(shutdown)
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}

// secure adds the response headers of a page that loads nothing from anywhere else.
func secure(next http.Handler, domain string) http.Handler {
	connect := "'self'"
	if domain != "" {
		connect += " wss://" + domain // Safari does not match 'self' against wss:
	}
	// 'wasm-unsafe-eval' is Bullet's WebAssembly; 'unsafe-inline' styles are the engine's HUD.
	csp := "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
		"img-src 'self' data: blob:; connect-src " + connect + "; frame-ancestors 'none'; base-uri 'none'"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		if r.TLS != nil {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}
