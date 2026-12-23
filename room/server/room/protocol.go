package room

import (
	"math"
	"strconv"

	"marble3.dev/room/physics"
)

// The protocol is JSON text frames, small enough to read in a browser's network tab.
//
// From a client (at most maxFrame bytes):
//
//	{"t":"in","seq":7,"x":0.7,"z":-0.7,"jump":true}   the direction held, in world x/z, and a jump
//	{"t":"ping","c":1234.5}                            answered {"t":"pong","c":1234.5,"k":<tick>}
//	{"t":"reset"}                                      puts the shared bodies back
//
// To a client:
//
//	{"t":"welcome","you":17,"slot":2,"world":"<version>","k":<tick>,
//	 "players":[{"id":17,"slot":2},…],"b":[[id,px,py,pz,qx,qy,qz,qw,vx,vy,vz,wx,wy,wz],…]}
//	{"t":"add","id":18,"slot":3,"k":<tick>,"s":[…13 numbers]}   a player's ball appeared
//	{"t":"del","id":18}                                and left
//	{"t":"s","n":<seq>,"k":<tick>,"ack":<input seq>,"f":1,"b":[[id,…],…]}
//	{"t":"reset","k":<tick>}                           bodies were teleported: snap, do not interpolate
//	{"t":"full"}                                       no slot free; the connection then closes
//
// A snapshot carries the bodies whose state changed since the last one; with "f":1, once a
// second, it carries them all, so a client that missed one is never wrong for long.

type inMessage struct {
	T    string   `json:"t"`
	Seq  uint32   `json:"seq"`
	X    float64  `json:"x"`
	Z    float64  `json:"z"`
	Jump bool     `json:"jump"`
	C    *float64 `json:"c"`
}

// Close codes the browser tells apart from a dropped connection.
const (
	closeIdle = 4000
	closeFull = 4001
	closeSlow = 4002
)

// appendFixed writes v with at most prec decimals and no trailing zeros.
func appendFixed(b []byte, v float32, prec int) []byte {
	if v != v || math.IsInf(float64(v), 0) {
		return append(b, '0') // JSON has no NaN; the room's guard has already respawned the body
	}
	start := len(b)
	b = strconv.AppendFloat(b, float64(v), 'f', prec, 32)
	if prec > 0 {
		end := len(b)
		for b[end-1] == '0' {
			end--
		}
		if b[end-1] == '.' {
			end--
		}
		b = b[:end]
	}
	if string(b[start:]) == "-0" {
		b = append(b[:start], '0')
	}
	return b
}

// appendState writes a body's 13 floats, comma separated: millimetres for the position, four
// decimals for the rotation, centimetres per second for the velocities.
func appendState(b []byte, s []float32) []byte {
	_ = s[physics.StateFloats-1]
	for i, v := range s[:physics.StateFloats] {
		if i > 0 {
			b = append(b, ',')
		}
		prec := 2
		switch {
		case i < 3:
			prec = 3
		case i < 7:
			prec = 4
		}
		b = appendFixed(b, v, prec)
	}
	return b
}

func appendBody(b []byte, id uint32, s []float32) []byte {
	b = append(b, '[')
	b = strconv.AppendUint(b, uint64(id), 10)
	b = append(b, ',')
	b = appendState(b, s)
	return append(b, ']')
}
