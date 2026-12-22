# Safe Wheelpack Explorer

An interactive, browser-based model of an S&G 6730-style Group 2 three-wheel safe lock, built for learning how the parts inside work. Dimensions are representative, not taken from factory drawings.

```
npm install
npm run dev      # http://localhost:5173
npm test         # mechanism tests (Vitest)
```

## What's modeled
- **Dial → spindle → drive cam**, turning one-for-one. Turning left (CCW) raises the number.
- **Pickup chain with flys.** The cam's drive pin pushes wheel 3's fly through its travel. When the fly hits a stop, the wheel turns, and its own pin then picks up the next wheel's fly. After you reverse direction it takes about a full turn per wheel to pick it up again. That is why the sequence is 4× left, 3× right, 2× left, then right to the stop.
- **Spring tension washer**: friction holds each wheel exactly where it was left.
- **Fence, lever and bolt.** The fence rides on the wheel rims. Only when all three gates are under it (within about ±1.5 numbers) can the nose drop fully into the cam gate. Turning right then pulls the lever and bolt back until the dial hits its stop.
- **Dial it for me**: a walkthrough of the whole combination. Each step shows its instruction, waits while you read it, then turns the dial. Untick "Show instructions" to dial straight through.
- **Dial console**: type commands such as `4l50 3r25 2l75 r` and press Enter to animate them. Tick "Hold the lever up" to keep the fence off the wheels, so you can study where each wheel lands without the lock opening.

## Layout
- `src/sim/`: the mechanism, pure TypeScript with no rendering. `simulation.ts` covers the pickup chain, lever and bolt; `combination.ts` covers dialing and setting gates; `commands.ts` parses the console commands.
- `src/render3d/`: the Three.js scene, built procedurally (exploded view, X-ray, click a part for an explanation).
- `src/render2d/`: SVG views: the front X-ray and the gate alignment strip.
- `src/ui/`: the dial widget and styles.
