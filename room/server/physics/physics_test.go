package physics

import (
	"math"
	"testing"
)

const dt = float32(1) / 60

var upright = [4]float32{0, 0, 0, 1}

func floor(t testing.TB, w *World) Body {
	t.Helper()
	b, err := w.Add(BodyDef{Shape: Box, Half: [3]float32{20, 0.5, 20}, Pos: [3]float32{0, -0.5, 0}, Quat: upright, Friction: -1})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func ball(t testing.TB, w *World, x, y, z float32) Body {
	t.Helper()
	b, err := w.Add(BodyDef{Shape: Sphere, Half: [3]float32{0.5}, Mass: 1, Pos: [3]float32{x, y, z}, Quat: upright, Friction: 0.8, LinDamping: 0.05, AngDamping: 0.2})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func read(w *World, b Body) (s [StateFloats]float32, awake bool) {
	active := []bool{false}
	w.Read([]Body{b}, s[:], active)
	return s, active[0]
}

func TestVersionIsThePinnedBullet(t *testing.T) {
	if got := BulletVersion(); got != "3.25" {
		t.Fatalf("built against Bullet %s, the browser's is 3.25", got)
	}
}

func TestWorldAndBodyLifecycle(t *testing.T) {
	w := NewWorld(-10)
	defer w.Close()
	floor(t, w)
	a := ball(t, w, 0, 2, 0)
	b := ball(t, w, 3, 2, 0)
	if w.BodyCount() != 3 {
		t.Fatalf("3 bodies added, world counts %d", w.BodyCount())
	}

	w.Remove(a)
	w.Remove(a) // twice is harmless
	if w.BodyCount() != 2 {
		t.Fatalf("after a removal the world counts %d", w.BodyCount())
	}
	// Everything on a removed handle is a no-op, and it reads as zeros.
	w.Push(a, [3]float32{100, 0, 0}, [3]float32{})
	w.SetPose(a, [3]float32{1, 1, 1}, upright)
	if w.Grounded(a) {
		t.Fatal("a removed body is grounded")
	}
	if s, awake := read(w, a); s != ([StateFloats]float32{}) || awake {
		t.Fatalf("a removed body reads %v", s)
	}
	w.Step(dt)

	c := ball(t, w, 6, 2, 0)
	if c != a {
		t.Fatalf("the freed handle %d was not reused: got %d", a, c)
	}
	if s, _ := read(w, b); s[0] != 3 {
		t.Fatalf("the other body moved to x=%v", s[0])
	}
}

func TestBadDefinitionsAreRefused(t *testing.T) {
	w := NewWorld(-10)
	defer w.Close()
	nan := float32(math.NaN())
	for name, def := range map[string]BodyDef{
		"NaN position":   {Shape: Sphere, Half: [3]float32{0.5}, Mass: 1, Pos: [3]float32{nan, 0, 0}, Quat: upright},
		"infinite mass":  {Shape: Sphere, Half: [3]float32{0.5}, Mass: float32(math.Inf(1)), Quat: upright},
		"negative mass":  {Shape: Sphere, Half: [3]float32{0.5}, Mass: -1, Quat: upright},
		"no radius":      {Shape: Sphere, Mass: 1, Quat: upright},
		"flat box":       {Shape: Box, Half: [3]float32{1, 0, 1}, Mass: 1, Quat: upright},
		"unknown shape":  {Shape: 7, Half: [3]float32{1, 1, 1}, Mass: 1, Quat: upright},
		"NaN quaternion": {Shape: Box, Half: [3]float32{1, 1, 1}, Mass: 1, Quat: [4]float32{0, nan, 0, 1}},
	} {
		if _, err := w.Add(def); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	if w.BodyCount() != 0 {
		t.Fatalf("refused bodies left %d in the world", w.BodyCount())
	}
}

func TestBallFallsRestsOnTheFloorAndSleeps(t *testing.T) {
	w := NewWorld(-10)
	defer w.Close()
	floor(t, w)
	b := ball(t, w, 0, 3, 0)
	if w.Grounded(b) {
		t.Fatal("grounded in mid-air")
	}
	lowest := float32(3)
	slept := false
	for i := 0; i < 60*8; i++ {
		w.Step(dt)
		s, awake := read(w, b)
		for _, v := range s {
			if v != v {
				t.Fatalf("step %d: NaN in %v", i, s)
			}
		}
		lowest = min(lowest, s[1])
		slept = slept || !awake
	}
	s, _ := read(w, b)
	// Landing at 7 units/s, a discrete step may overshoot by one step of travel, 0.12, and no more.
	if lowest < 0.5-0.13 {
		t.Fatalf("the ball sank to y=%v: its radius is 0.5", lowest)
	}
	if math.Abs(float64(s[1]-0.5)) > 0.02 {
		t.Fatalf("at rest at y=%v, want 0.5", s[1])
	}
	if !w.Grounded(b) {
		t.Fatal("at rest but not grounded")
	}
	if !slept {
		t.Fatal("eight seconds at rest and Bullet still simulates it")
	}
}

func TestPushMovesThatBodyOnly(t *testing.T) {
	w := NewWorld(-10)
	defer w.Close()
	floor(t, w)
	a := ball(t, w, -3, 0.5, 0)
	b := ball(t, w, 3, 0.5, 0)
	for i := 0; i < 60; i++ {
		w.Push(a, [3]float32{0, 0, 10}, [3]float32{})
		w.Step(dt)
	}
	sa, _ := read(w, a)
	sb, _ := read(w, b)
	if sa[2] < 1 {
		t.Fatalf("a second of force moved the ball %v", sa[2])
	}
	if math.Abs(float64(sb[0]-3)) > 0.001 || math.Abs(float64(sb[2])) > 0.001 {
		t.Fatalf("the other ball moved to %v", sb[:3])
	}

	// A force lasts one step: with none applied the ball only coasts.
	before := sa[9]
	w.Step(dt)
	sa, _ = read(w, a)
	if sa[9] > before {
		t.Fatalf("still accelerating with no force: %v → %v", before, sa[9])
	}
}

func TestSetPoseTeleportsAndStops(t *testing.T) {
	w := NewWorld(0)
	defer w.Close()
	b := ball(t, w, 0, 0, 0)
	w.Push(b, [3]float32{}, [3]float32{5, 0, 0})
	w.Step(dt)
	w.SetPose(b, [3]float32{7, 8, 9}, upright)
	w.Step(dt)
	s, _ := read(w, b)
	if s[0] != 7 || s[1] != 8 || s[2] != 9 || s[7] != 0 {
		t.Fatalf("after the teleport: %v", s)
	}
}

func TestStackOfBoxesStaysAboveTheFloor(t *testing.T) {
	w := NewWorld(-10)
	defer w.Close()
	floor(t, w)
	var boxes []Body
	for i := 0; i < 5; i++ {
		b, err := w.Add(BodyDef{Shape: Box, Half: [3]float32{0.5, 0.5, 0.5}, Mass: 1, Pos: [3]float32{0, 0.5 + float32(i), 0}, Quat: upright, Friction: 0.8, LinDamping: 0.05, AngDamping: 0.2})
		if err != nil {
			t.Fatal(err)
		}
		boxes = append(boxes, b)
	}
	states := make([]float32, len(boxes)*StateFloats)
	awake := make([]bool, len(boxes))
	for i := 0; i < 60*5; i++ {
		w.Step(dt)
		w.Read(boxes, states, awake)
		for j := range boxes {
			if y := states[j*StateFloats+1]; y != y || y < 0.5+float32(j)-0.06 {
				t.Fatalf("step %d: box %d at y=%v", i, j, y)
			}
		}
	}
}

func BenchmarkStep(b *testing.B) {
	for _, n := range []int{20, 100, 500} {
		b.Run(itoa(n)+"-bodies", func(b *testing.B) {
			w := NewWorld(-10)
			defer w.Close()
			floor(b, w)
			handles := make([]Body, n)
			for i := range handles {
				// A loose grid, dropped: bodies collide and settle while the benchmark runs.
				handles[i] = ball(b, w, float32(i%10)*1.1-5, 1+float32(i/100)*1.2, float32(i/10%10)*1.1-5)
			}
			states := make([]float32, n*StateFloats)
			awake := make([]bool, n)
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				if i%120 == 0 {
					for _, h := range handles {
						w.Push(h, [3]float32{}, [3]float32{0, 3, 0}) // keep them awake
					}
				}
				w.Step(dt)
				w.Read(handles, states, awake)
			}
		})
	}
}

func itoa(n int) string {
	if n < 10 {
		return string(rune('0' + n))
	}
	return itoa(n/10) + string(rune('0'+n%10))
}
