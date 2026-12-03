import { useDialKit, useDialKitController, type DialConfig, type DialKitController } from "dialkit"
import { resolveDialValues } from "dialkit/store"
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react"
import { buildDefaultsSnippet, copyText } from "../../lib/dial-copy"

// Loader: dots with a word beside them ("Searching..."). Two kinds:
// Orbit (and Orbit v2, Orbit tech): dots travelling round ellipses, with an intro and outro.
// Shuffle: a grid (or disc) of faint dots with activity running through it: Neural for
// searching, Water for a task like writing (Task folder runs one into the other).
// Sizes are design px, drawn through one unit (--u), so the loader scales with its parent's width.

// easeInOutSine: between the two extremes this traces a sine, the smoothest swing
const SINE = "cubic-bezier(0.37, 0, 0.63, 1)"

export const waveLoaderConfig = {
    // the loader's width as part of its parent's (1 = fills it)
    Scale: [0.28, 0.1, 2, 0.01],
    // for dark backdrops: every black part (dots, lines, paths, the word and its shimmer)
    // turns white, keeping its opacity
    lightMode: true,
    // Orbit: a single dot pops in, travels round an (invisible) ellipse on a cubic bezier,
    // then pops out again, and after a pause it starts over (Orbit folder)
    // Shuffle: a 4 x 4 grid of dots, faint, with a few lit at a time in a random shape that
    // keeps changing, quickly (Shuffle folder)
    // Orbit v2: just one dot going round one ellipse, with the same movement as Orbit (its
    // speed, slowing behind, windup, loop, intro); its own shape below (Orbit v2 folder)
    // Orbit tech: Orbit with square dots joined by thin lines, like a circuit; it moves exactly
    // like Orbit (Orbit folder) and has its own look (Orbit tech folder)
    // Speaker: Shuffle's activity on a hexagon of dots in staggered rows, like the grille of
    // a speaker (Speaker folder for its layout; the rest from Shuffle and Task)
    Variant: { type: "select", options: ["Orbit", "Orbit tech", "Orbit v2", "Shuffle", "Speaker"], default: "Shuffle" },
    replay: { type: "action" }, // starts the animation over
    copyValues: { type: "action", label: "Copy values" },
    "Orbit tech": {
        scale: [0.86, 0.25, 3, 0.01], // how big the animation is next to the word
        size: [17.5, 4, 40, 0.5], // the dots, px
        dotRadius: [0, 0, 50, 0.5], // their corners: 0 = square, 50 = round
        color: { type: "color", default: "#171717" },
        connectMode: { type: "select", options: ["Loop", "All"], default: "Loop" },
        lineColor: { type: "color", default: "#171717" },
        lineOpacity: [0.23, 0, 1, 0.01],
        lineWidth: [1.5, 0.25, 8, 0.25], // px
    },
    "Orbit v2": {
        scale: [0.51, 0.25, 3, 0.01], // how big the animation is next to the word
        size: [26, 4, 60, 0.5], // the dot, px
        radiusX: [83, 10, 200, 1], // px, half the ellipse's width
        radiusY: [27, 0, 120, 1], // px, half its height
        tilt: [0, -90, 90, 1],
        start: [90, -180, 180, 1], // where the dot starts (90 = bottom)
        direction: { type: "select", options: ["Bottom to right", "Bottom to left"], default: "Bottom to right" },
        showPath: true,
        pathColor: { type: "color", default: "#171717" },
        pathOpacity: [0.35, 0, 1, 0.01],
        pathWidth: [3, 0.25, 12, 0.25], // px
        // a gap in the line around the dot, moving with it
        cutout: true,
        cutoutGap: [6, 0, 30, 0.5], // px between the dot's edge and the line's ends
    },
    // Speaker: the metro speaker grille. The dots stand in columns, every other column half a
    // dot lower; the outline is a hexagon: straight walls left and right, sides sloping half
    // a dot per column up to a short flat top (and the same below). The photo: 11 columns of
    // 6, 9, 10, 11, 12, 11, 12, 11, 10, 9, 6 = 107 dots (tallest 12)
    Speaker: {
        scale: [0.3, 0.1, 3, 0.01],
        columns: [11, 3, 25, 2], // columns across (odd, so one stands in the middle)
        tallest: [11, 2, 30, 1], // dots in the tallest columns (the photo: 12)
        flatTop: [1, 0, 8, 1], // columns either side of the middle that reach the full height
        // the outer walls lose their end dots, so the walls meet the slopes on a cut corner
        cutCorners: true,
        // Upright: walls left and right (as in the metro); Turned: a quarter turn, walls top and bottom
        orientation: { type: "select", options: ["Upright", "Turned"], default: "Upright" },
        size: [17, 4, 60, 0.5], // px, each dot (the photo: about 0.42 of pitch)
        dotRadius: [50, 0, 50, 0.5], // its corners: 50 = round
        pitch: [40, 10, 100, 0.5], // px between dots in a column
        colGap: [1, 0.5, 1.5, 0.01], // columns apart, as a share of pitch (the photo: 1)
        // Task: search, write, done like Shuffle (Task folder). Slices: the hexagon's six
        // triangular slices light one after another round the shape, each fading behind
        animation: { type: "select", options: ["Task", "Slices"], default: "Task" },
        // the writing part of the task: the slices going round, or Shuffle's water band
        writing: { type: "select", options: ["Slices", "Water"], default: "Slices" },
        sliceMs: [220, 40, 2000, 10], // Slices: ms each slice leads
        sliceTrail: [2, 0, 5, 0.1], // Slices: slices behind the lead that are still fading out
        sliceFadeMs: [120, 0, 1000, 10], // Slices: how quickly a slice lights up
        sliceDir: { type: "select", options: ["Clockwise", "Anticlockwise"], default: "Clockwise" },
        // Radar: a line sweeps round smoothly and each dot lights as it passes, with the trail
        // fading behind (sliceMs then = ms per sixth of a turn, sliceTrail in sixths); Slices:
        // the six slices light whole, one after another
        sweep: { type: "select", options: ["Radar", "Slices"], default: "Radar" },
        // within a slice, the dots light from the middle outwards over this share of a slice
        sliceStagger: [0, 0, 1, 0.01],
    },
    Shuffle: {
        // puts every Shuffle setting back to the standard ones below (the other folders stay)
        resetShuffle: { type: "action", label: "Reset Shuffle" },
        // how big the animation is next to the word (1 = as designed; the word stays the same)
        scale: [0.35, 0.25, 3, 0.01],
        grid: [9, 2, 12, 1], // dots per side
        // circle: only the dots within a circle the grid's width are used (the corners go), so
        // the grid reads as a round disc of dots
        circle: true,
        size: [30, 6, 60, 0.5], // px, each dot
        dotRadius: [10, 0, 50, 0.5], // its corners, as a share of the dot: 50 = round, 0 = square
        pitch: [44, 10, 100, 0.5], // px centre to centre
        color: { type: "color", default: "#171717" },
        on: [1, 0, 1, 0.01], // opacity of a lit dot
        off: [0.15, 0, 1, 0.01], // opacity of the rest
        active: [6, 1, 16, 1], // dots lit at a time
        // Connected: the lit dots always touch, side by side (blocks like in a puzzle game);
        // Scattered: anywhere in the grid
        shape: { type: "select", options: ["Connected", "Scattered"], default: "Connected" },
        stepMs: [40, 10, 1500, 5], // ms each shape shows
        fadeMs: [70, 0, 600, 10], // Quick: ms a dot takes to light up or dim
        // Quick: a new shape every step, with a short fade. Smooth: the shapes blend into each
        // other, each fade lasting most of a step on a soft ease. Crawl: like Smooth, but each
        // step moves just one dot, so the shape creeps around the grid
        // Water: the lit dots behave like water in a glass being gently rocked: a level (from
        // active), a surface that tilts from side to side and a small ripple; each dot is as lit
        // as it is under water
        // Neural: like brain activity: a new cluster fires every stepMs (a little irregular) and
        // lives for life ms, fading in and out on its own, so 2 or 3 overlap and blend; each
        // usually fires next to the one before, so the activity drifts across the grid
        transition: { type: "select", options: ["Quick", "Smooth", "Crawl", "Water", "Neural"], default: "Water" },
        life: [660, 100, 3000, 10], // Neural: ms one cluster lasts, in and out (longer than stepMs = overlap)
        rise: [0.65, 0.05, 0.9, 0.01], // Neural: part of its life spent fading in (the rest fading out)
        nearby: [1, 0, 1, 0.01], // Neural: how often the next cluster fires next to the last one
        jitter: [0, 0, 1, 0.01], // Neural: how irregular the firing is (0 = a steady beat)
        blend: [0.6, 0.2, 1.5, 0.01], // Smooth and Crawl: the fade as part of a step
        // Water: Around = the glass turns all the way round, so the water runs along every edge
        // in turn (bottom, right, top, left); Rock = it tips from side to side
        waterMotion: { type: "select", options: ["Around", "Rock"], default: "Around" },
        // Random: the glass wanders, turning one way then the other at random (a new wander
        // on every load), so the water reaches every edge but never in a fixed order
        aroundDir: { type: "select", options: ["Random", "Clockwise", "Anticlockwise"], default: "Clockwise" },
        sloshMs: [1850, 200, 8000, 10], // Water: ms for one rock, or one time round
        tilt: [1.75, 0, 4, 0.05], // Water: how far up the side the water climbs, in rows
        ripple: [0.12, 0, 1, 0.01], // Water: height of the little waves on the surface, in rows
        soft: [0.59, 0.05, 2, 0.01], // Water: how soft the surface is (rows over which a dot fades)
        // Water (Around): the water is a band along the outer edge, edgeMin to edgeMax dots deep,
        // its depth wandering along the edge and over time so it never reads as one even line.
        // arc: degrees of the edge it covers at full strength; trail: degrees behind it over
        // which it fades out, like a tail as it goes round
        edgeMin: [1, 0.5, 6, 0.1],
        edgeMax: [2, 0.5, 6, 0.1],
        arc: [110, 10, 360, 1],
        trail: [140, 0, 360, 1],
        rampMs: [900, 0, 3000, 10],
        // Water taking over from Neural: the lit dots gather into a blob that travels across
        // the grid to where the water starts (gatherMs), and the band grows out of it from there
        gatherMs: [700, 0, 3000, 10],
        gatherSize: [1, 0.4, 3, 0.05], // the travelling blob's radius, in dots // Water: how long the water takes to come in when it starts
        // intro/outro (the Intro folder's curves and order): ms from the first dot starting to the
        // last, spread evenly over however many dots there are (instead of Intro's per-dot stagger)
        introMs: [500, 0, 4000, 10],
        outroMs: [350, 0, 4000, 10],
    },
    // Shuffle as a task goes along: searching (Neural) for searchMs, then the task itself, like
    // writing (Water). The word changes with it, through Label's blur swap (wordFadeMs, wordBlur).
    // Search / Write: hold that one; Off: Shuffle's own transition and the Label word
    Task: {
        sequence: { type: "select", options: ["Search, write, done", "Search, then write", "Search", "Write", "Off"], default: "Search, write, done" },
        searchMs: [7500, 500, 20000, 100], // from when the dots are in
        writeMs: [6000, 500, 20000, 100], // Search, write, done: how long it writes before the end
        searchText: { type: "text", default: "Searching..." },
        writeText: { type: "text", default: "Writing..." },
        doneText: { type: "text", default: "Done" }, // the word once done (empty: keeps the writing word)
        // the end: the band does one last, faster lap (lapMs, speeding up from its pace), then
        // every dot fills up to on over fillMs. fillFrom: Band = spreading out from where the
        // band ends, Rim in = from the edge to the middle, Together = all at once
        lapMs: [900, 200, 4000, 10],
        fillMs: [700, 0, 4000, 10],
        fillFrom: { type: "select", options: ["Band", "Rim in", "Together"], default: "Band" },
        // ready for the next prompt (loop): done holds for holdMs, then the dots clear back to
        // rest one after another (clearMs from the first to the last, each fading over
        // clearFadeMs, in clearOrder) and it starts searching again
        loop: true,
        holdMs: [1500, 0, 10000, 50],
        clearMs: [600, 0, 4000, 10],
        clearFadeMs: [300, 20, 2000, 10],
        clearOrder: { type: "select", options: ["Random", "Rim in", "Middle out"], default: "Random" },
    },
    // Orbit: the loader coming in and going out, as after a button press. The dots pop in one
    // after another, and pop out the same way. visible is the button: off = out, on = in
    Intro: {
        visible: true,
        // in and out on their own, over and over (holdMs shown, gapMs gone)
        demo: false,
        holdMs: [2500, 300, 10000, 50],
        gapMs: [700, 0, 5000, 50],
        in: { type: "easing", duration: 0.45, ease: [0.34, 1.56, 0.64, 1] }, // each dot (back-out: a little overshoot)
        inStagger: [90, 0, 600, 5], // ms between one dot and the next
        // which dot comes first: Top to bottom = by where the dots are as it starts, highest
        // first; Left to right likewise; Path order = path by path
        // From centre: the middle first, outwards (Shuffle); Path order: Orbit's paths in turn,
        // Shuffle's dots row by row
        order: { type: "select", options: ["Top to bottom", "Left to right", "From centre", "Path order"], default: "Top to bottom" },
        out: { type: "easing", duration: 0.3, ease: [0.55, 0, 0.75, 0.25] }, // each dot
        outStagger: [70, 0, 600, 5],
        outOrder: { type: "select", options: ["Same as in", "Reversed"], default: "Same as in" },
        fromScale: [0, 0, 1, 0.01], // the size a dot grows from and shrinks back to
    },
    Orbit: {
        // puts every Orbit setting back to the standard ones below (the other folders stay)
        resetOrbit: { type: "action", label: "Reset Orbit" },
        // thin lines between the dots, following them as they move. Loop: one closed shape
        // through every dot, in order round the middle (4 dots make a 4-sided shape, sometimes a
        // rectangle). All: a line between every two dots, like a constellation
        connect: true,
        connectMode: { type: "select", options: ["Loop", "All"], default: "Loop" },
        lineColor: { type: "color", default: "#171717" },
        lineOpacity: [0, 0, 1, 0.01],
        lineWidth: [1.5, 0.25, 8, 0.25], // px at design size
        // how big the animation is next to the word (1 = as designed; the word stays the same)
        scale: [0.7, 0.25, 3, 0.01],
        size: [19, 4, 40, 0.5], // the dot, px
        // the dots' corners, as a share of the dot: 50 = round, 0 = square
        dotRadius: [50, 0, 50, 0.5],
        // Loop: no coming in and going out; every dot just keeps going round its path
        loop: true,
        // dots on each path, evenly spaced along it (equal distances, not equal angles) and
        // moving together as one ring
        dotsPerPath: [2, 1, 24, 1],
        // every dot slowly fades up and down on its own, each at its own pace and moment
        twinkle: false,
        twinkleLow: [0.2, 0, 1, 0.01], // its faintest
        twinkleHigh: [1, 0, 1, 0.01], // its brightest
        twinkleMs: [1800, 200, 6000, 10], // ms from bright to faint and back, on average
        twinkleSpread: [0.5, 0, 0.9, 0.01], // how much the dots' paces differ (0 = all the same)
        // Particles: every path gets its own (random but fixed) ellipse, turn, start, speed and
        // direction (all the same size), all within cloudRadius, so the dots swirl like particles in a round cloud
        // (paths sets how many; tilt, radiusX/Y and the fan/mirror settings then do nothing)
        particles: true,
        cloudRadius: [120, 10, 240, 1], // px, the cloud's radius (no path goes past it)
        speedSpread: [0.4, 0, 1, 0.01], // how much the particles' speeds differ (0 = all the same)
        // how many paths, each with its own dot (all the same ellipse, turned).
        // Fan: turned from -tilt to +tilt (2 paths = mirror images crossing like an X).
        // Even: spread evenly all round, tilt + 180/paths apart
        paths: [2, 1, 40, 1],
        spread: { type: "select", options: ["Fan", "Even"], default: "Fan" },
        // Mirrored: dots on mirrored paths move as each other's mirror image, so they meet where
        // the paths cross. Same way: all go round the same way, twinOffset degrees apart
        twinMotion: { type: "select", options: ["Mirrored", "Same way"], default: "Mirrored" },
        twinOffset: [180, 0, 359, 1], // Same way only: degrees between one dot and the next
        // with 3 or more paths, half the dots start on the opposite side of their path (half a
        // lap on): with Mirrored, the mirrored half; with Same way, the second half
        splitStart: true,
        color: { type: "color", default: "#171717" },
        // the path: an ellipse, drawn faintly
        showPath: true,
        pathColor: { type: "color", default: "#171717" },
        pathOpacity: [0, 0, 1, 0.01],
        pathWidth: [1, 0.25, 4, 0.25], // px
        radiusX: [76, 10, 200, 1], // px, half its width
        radiusY: [26, 0, 120, 1], // px, half its height
        tilt: [-45, -90, 90, 1], // degrees the ellipse is turned
        // where the dot comes in, in degrees round the ellipse: 90 = bottom, 0 = right,
        // -90 = top, 180 = left
        start: [90, -180, 180, 1],
        laps: [2, 0, 8, 1], // full times round before the last stretch
        sweep: [255, 0, 360, 1], // degrees of that last stretch (laps 1 + 255 = once round, then on to the upper left)
        direction: { type: "select", options: ["Bottom to right", "Bottom to left"], default: "Bottom to left" },
        // the dot slows down behind (the top of the ellipse) and speeds up again in front
        // (the bottom): 0 = the same speed all the way round
        depthSpeed: [0.25, 0, 0.9, 0.01],
        // dots get smaller behind (the top of their ellipse) and are full size in front (the
        // bottom), for depth: how much smaller at the very back (0 = no change)
        depthSize: [0, 0, 0.9, 0.01],
        lapMs: [2600, 400, 8000, 10], // ms for one time round at full speed, on average
        // the windup: from standing still up to full speed over the first windup degrees, its
        // speed curve a cubic bezier (x1, y1, x2, y2); after that the pace stays steady
        windup: [274, 0, 360, 1],
        x1: [0.3, 0, 1, 0.01],
        y1: [0, -1, 2, 0.01],
        x2: [0.2, 0, 1, 0.01],
        y2: [1, -1, 2, 0.01],
        windStart: [0.06, 0.01, 1, 0.01], // its speed at the very start (as part of full speed)
        // coming in and going out: grows from (and shrinks back to) inScale, fading
        inMs: [250, 0, 1000, 10],
        outMs: [250, 0, 1000, 10],
        inScale: [0, 0, 1, 0.01],
        popEasing: { type: "select", options: ["cubic-bezier(0.34, 1.56, 0.64, 1)", "ease-out", "cubic-bezier(0.16, 1, 0.3, 1)"], default: "cubic-bezier(0.34, 1.56, 0.64, 1)" }, // in: back-out (overshoots a touch), ease-out, expo-out (out: the same, reversed)
        pause: [0.4, 0, 3, 0.05], // s with no dot before it comes in again
    },
    // the word to the right of the dots, in Geist (the site's variable font: every weight)
    Label: {
        show: true,
        // Animation: the animation sits exactly in the middle and the word hangs off to its
        // right (the loader keeps an empty space on the left as wide as the gap and the word).
        // Whole loader: the animation and the word are centred together
        centreOn: { type: "select", options: ["Animation", "Whole loader"], default: "Whole loader" },
        text: { type: "text", default: "Searching..." },
        font: { type: "select", options: ["Geist", "Geist Mono"], default: "Geist" }, // both load every weight
        size: [77, 24, 204, 1],
        weight: [400, 100, 900, 10],
        letterSpacing: [0.01, -0.1, 0.1, 0.005], // em
        color: { type: "color", default: "#171717" },
        opacity: [0.2, 0, 1, 0.01], // the word's own colour; the shimmer band stays full
        gap: [40, 0, 120, 1], // from the dots
        nudgeY: [0, -20, 20, 0.5], // optical centring against the dots
        // when the word changes (Task: searching to writing) the old one blurs and fades out,
        // then the new one comes in out of the blur
        wordFadeMs: [250, 0, 1000, 10], // out and in together
        wordBlur: [6, 0, 24, 0.5], // px at the word's design size
    },
    // a lighter band that sweeps through the word, left to right, then waits
    Shimmer: {
        on: true,
        color: { type: "color", default: "#171717" }, // the band's colour, at full opacity
        width: [0.61, 0.05, 1, 0.01], // the band's width, as part of the word's
        duration: [3.25, 0.5, 6, 0.05], // s, one sweep plus the wait after it
        sweep: [0.7, 0.1, 1, 0.01], // part of that time the band is moving (the rest it waits)
        easing: { type: "select", options: ["ease-in-out", "linear", "ease-in", "ease-out"], default: "ease-in-out" },
    },
} satisfies DialConfig

export type WaveLoaderValues = ReturnType<typeof useDialKit<typeof waveLoaderConfig>>
const SITE_VALUES = resolveDialValues(waveLoaderConfig, {}) as WaveLoaderValues

// lightMode: the same values with every black-ish colour turned white
const WHITE = "#FFFFFF"
function inLightMode(v: WaveLoaderValues): WaveLoaderValues {
    return {
        ...v,
        Shuffle: { ...v.Shuffle, color: WHITE },
        Orbit: { ...v.Orbit, color: WHITE, lineColor: WHITE, pathColor: WHITE },
        "Orbit v2": { ...v["Orbit v2"], pathColor: WHITE },
        "Orbit tech": { ...v["Orbit tech"], color: WHITE, lineColor: WHITE },
        Label: { ...v.Label, color: WHITE },
        Shimmer: { ...v.Shimmer, color: WHITE },
    }
}

// cubic-bezier(x1, y1, x2, y2) as a function: progress (0..1) in, eased value out
function bezierAt(x1: number, y1: number, x2: number, y2: number) {
    const coord = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3
    return (x: number) => {
        let lo = 0
        let hi = 1
        for (let i = 0; i < 30; i++) {
            const mid = (lo + hi) / 2
            if (coord(mid, x1, x2) < x) lo = mid
            else hi = mid
        }
        return coord((lo + hi) / 2, y1, y2)
    }
}

// a fixed "random" number from 0 to 1 for dot i (salt picks a different number for the
// same dot), the same on every render
function seeded(i: number, salt: number) {
    // an integer hash (mulberry32's mix), well spread even for neighbouring dots
    let t = (Math.imul(i + 1, 0x9e3779b9) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** The loader's dials (DialKit on the dev server; the defaults above on the built site). */
// saved panel values from before the end state still say "Search, then write"; move them on
// once, through the panel itself (so an open tab doesn't write its old values back)
const END_STATE_FLAG = "wave-loader-9:end-state-2"
const SEARCH_FLAG = "wave-loader-9:search-7500"
const SPEAKER_FLAG = "wave-loader-9:speaker-11-11-1"

export function useWaveLoaderDials(onAction?: (action: string) => void): WaveLoaderValues {
    // DEV is fixed per build, so the hook order never changes
    if (!import.meta.env.DEV) return SITE_VALUES
    // (a controller, so Reset Orbit can put that folder's values back)
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const ctrl = useRef<DialKitController<typeof waveLoaderConfig> | null>(null)
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const dials = useDialKitController("Loader", waveLoaderConfig, {
        id: "wave-loader-9",
        persist: true,
        onAction: (action) => {
            if (action.endsWith("resetOrbit")) ctrl.current?.setValues({ Orbit: orbitDefaults() } as never)
            if (action.endsWith("resetShuffle")) ctrl.current?.setValues({ Shuffle: shuffleDefaults() } as never)
            onAction?.(action)
        },
    })
    ctrl.current = dials
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
        try {
            if (!localStorage.getItem(END_STATE_FLAG)) {
                const t = dials.values.Task
                dials.setValues({ Task: { sequence: "Search, write, done", doneText: t.doneText || "Done" } } as never)
                localStorage.setItem(END_STATE_FLAG, "1")
            }
            // Speaker: 11 columns, tallest 11, flat top 1 (for browsers that saved others)
            if (!localStorage.getItem(SPEAKER_FLAG)) {
                dials.setValues({ Speaker: { columns: 11, tallest: 11, flatTop: 1 } } as never)
                localStorage.setItem(SPEAKER_FLAG, "1")
            }
            // searching 1.5 s longer (6000 to 7500), for browsers that saved the old length
            if (!localStorage.getItem(SEARCH_FLAG)) {
                if (dials.values.Task.searchMs === 6000) dials.setValues({ Task: { searchMs: 7500 } } as never)
                localStorage.setItem(SEARCH_FLAG, "1")
            }
        } catch {}
    }, [])
    return dials.values as WaveLoaderValues
}

// the Orbit folder's standard values (from the config above), without its button
function orbitDefaults() {
    const { resetOrbit: _button, ...rest } = SITE_VALUES.Orbit as Record<string, unknown>
    return rest
}

function shuffleDefaults() {
    const { resetShuffle: _button, ...rest } = SITE_VALUES.Shuffle as Record<string, unknown>
    return rest
}

export function WaveLoader({ values: given = SITE_VALUES, run = 0, className, style }: { values?: WaveLoaderValues; run?: number; className?: string; style?: CSSProperties }) {
    const values = useMemo(() => (given.lightMode ? inLightMode(given) : given), [given])
    const isOrbitV2 = values.Variant === "Orbit v2"
    const isOrbitTech = values.Variant === "Orbit tech"
    const isOrbit = values.Variant === "Orbit" || isOrbitV2 || isOrbitTech // all run on Orbit's machinery
    const isSpeaker = values.Variant === "Speaker"
    const isShuffle = values.Variant === "Shuffle" || isSpeaker // Speaker runs on Shuffle's machinery
    const spk = values.Speaker
    const shuf = isSpeaker
        ? { ...values.Shuffle, scale: spk.scale, size: spk.size, dotRadius: spk.dotRadius, pitch: spk.pitch }
        : values.Shuffle
    const shufN = Math.max(2, Math.round(shuf.grid))
    // the dots: where each is (x, y in pitches from the middle, y down), how far in from the
    // outer edge it is (in dots), its neighbours and (Speaker) which of the six slices it is in
    const layout = useMemo(() => {
        const spots: { x: number; y: number; edge: number; slice: number }[] = []
        if (isSpeaker) {
            // column d (- left, + right of the middle): the middle column's dots sit on whole
            // steps, the next column's on half steps, and so on; a column reaches up to h(d):
            // the full height across the flat top, then half a dot less per column outwards
            const D = Math.max(1, Math.floor(Math.round(spk.columns) / 2))
            const H = (Math.max(2, Math.round(spk.tallest)) - 1) / 2
            const F = Math.round(spk.flatTop)
            const reach = (d: number) => H - 0.5 * Math.max(0, Math.abs(d) - F)
            const cols: { d: number; ys: number[] }[] = []
            for (let d = -D; d <= D; d++) {
                const o = Math.abs(d) % 2 === (Math.round(spk.tallest) % 2 === 0 ? 1 : 0) ? 0.5 : 0 // half steps or whole
                const h = reach(d)
                const ys: number[] = []
                for (let y = o - Math.ceil(h + 1); y <= h + 1e-6; y++) if (Math.abs(y) <= h + 1e-6) ys.push(y)
                // the walls lose their end dots: a cut corner where they meet the slopes
                cols.push({ d, ys: spk.cutCorners && Math.abs(d) === D && ys.length > 2 ? ys.slice(1, -1) : ys })
            }
            // the six corners (for the slices): the walls' ends and the top and bottom
            const wallH = Math.max(...cols[0].ys.map(Math.abs))
            const cornerA = (Math.atan2(wallH, D * spk.colGap) * 180) / Math.PI
            for (const { d, ys } of cols) {
                const top = Math.max(...ys.map(Math.abs))
                for (const y0 of ys) {
                    let x = d * spk.colGap
                    let y = y0
                    // edge: dots in from the outline, up the column or across to the wall
                    const edge = Math.min(top - Math.abs(y0), D - Math.abs(d))
                    // slice by angle (up = +): right wall, upper right, upper left, left wall, ...
                    const a = (Math.atan2(-y, x) * 180) / Math.PI
                    const bounds = [-cornerA, cornerA, 90, 180 - cornerA, 180 + cornerA, 270]
                    const a2 = (((a + cornerA) % 360) + 360) % 360 - cornerA
                    const slice = x === 0 && y === 0 ? -1 : Math.max(0, bounds.findIndex((b, n) => a2 >= b && a2 < (bounds[n + 1] ?? 360 - cornerA)))
                    if (spk.orientation === "Turned") [x, y] = [y, x]
                    spots.push({ x, y, edge, slice })
                }
            }
        } else {
            const m = (shufN - 1) / 2
            for (let r = 0; r < shufN; r++)
                for (let c = 0; c < shufN; c++) {
                    // circle: only the dots within a circle as wide as the grid
                    if (shuf.circle && Math.hypot(c - m, r - m) > shufN / 2 + 0.01) continue
                    spots.push({ x: c - m, y: r - m, edge: 0, slice: -1 })
                }
            // how far in from the outer edge: from the disc's rim, or the square's sides
            const d = (p: { x: number; y: number }) => (shuf.circle ? Math.hypot(p.x, p.y) : Math.max(Math.abs(p.x), Math.abs(p.y)))
            const rim = Math.max(...spots.map(d))
            spots.forEach((p) => (p.edge = rim - d(p)))
        }
        const near = isSpeaker ? Math.max(1, Math.hypot(spk.colGap, 0.5)) * 1.02 : 1.02 // a neighbour: one dot along, or in the next column
        const adj = spots.map((p, i) => spots.flatMap((o, j) => (j !== i && Math.hypot(o.x - p.x, o.y - p.y) <= near ? [j] : [])))
        const minX = Math.min(...spots.map((p) => p.x))
        const minY = Math.min(...spots.map((p) => p.y))
        const w = Math.max(...spots.map((p) => p.x)) - minX
        const h = Math.max(...spots.map((p) => p.y)) - minY
        return { spots, adj, minX, minY, w, h, key: `${isSpeaker}-${shufN}-${shuf.circle}-${spk.columns}-${spk.tallest}-${spk.flatTop}-${spk.orientation}-${spk.cutCorners}-${spk.colGap}` }
    }, [isSpeaker, shufN, shuf.circle, spk.columns, spk.tallest, spk.flatTop, spk.orientation, spk.cutCorners, spk.colGap])
    const shufBox = layout.w * shuf.pitch + shuf.size // px, the dots' width
    const shufBoxH = layout.h * shuf.pitch + shuf.size // and height
    // Shuffle: the activity only runs once the intro has brought all the dots in (and stops
    // before the outro takes them away); see the intro effect further down
    const [shufActive, setShufActive] = useState(false)
    // Task: which part of the task Shuffle shows (search, then write), and so its transition
    const task = values.Task
    const slicesOn = isSpeaker && spk.animation === "Slices"
    const taskOn = isShuffle && !slicesOn && task.sequence !== "Off"
    const [phase, setPhase] = useState<"search" | "write" | "done">("search")
    const [cycle, setCycle] = useState(0) // prompts so far (loop)
    const taskEnds = taskOn && task.sequence === "Search, write, done"
    useEffect(() => {
        setPhase("search")
        if (!taskOn || !shufActive || (task.sequence !== "Search, then write" && !taskEnds)) return
        const t = window.setTimeout(() => setPhase("write"), task.searchMs)
        // the word changes once the fill is under way (Water plays the lap and fill itself)
        const t2 = taskEnds ? window.setTimeout(() => setPhase("done"), task.searchMs + task.writeMs + task.lapMs) : 0
        // loop: once the dots have cleared (Water plays the clear), the next prompt starts
        const cleared = task.searchMs + task.writeMs + task.lapMs + task.fillMs + task.holdMs + task.clearMs + task.clearFadeMs
        const t3 = taskEnds && task.loop ? window.setTimeout(() => setCycle((c) => c + 1), cleared + 30) : 0
        return () => (clearTimeout(t), clearTimeout(t2), clearTimeout(t3))
    }, [taskOn, taskEnds, shufActive, task.sequence, task.searchMs, task.writeMs, task.lapMs, task.fillMs, task.holdMs, task.clearMs, task.clearFadeMs, task.loop, cycle, run])
    const taskPhase = !taskOn ? null : task.sequence === "Search" ? "search" : task.sequence === "Write" ? "write" : phase
    const writeWith = isSpeaker && spk.writing === "Slices" ? "Slices" : "Water"
    const shufTransition = slicesOn ? "Slices" : taskPhase === "search" ? "Neural" : taskPhase === "write" || taskPhase === "done" ? writeWith : shuf.transition
    // Orbit v2: Orbit's movement settings, with one path, one dot and its own shape
    const v2 = values["Orbit v2"]
    const orbit = isOrbitV2
        ? {
              ...values.Orbit,
              particles: false,
              paths: 1,
              dotsPerPath: 1,
              connect: false,
              dotRadius: 50, // v2 keeps round dots
              size: v2.size,
              radiusX: v2.radiusX,
              radiusY: v2.radiusY,
              tilt: v2.tilt,
              start: v2.start,
              direction: v2.direction,
              showPath: v2.showPath,
              pathOpacity: v2.pathOpacity,
              pathColor: v2.pathColor,
              pathWidth: v2.pathWidth,
          }
        : isOrbitTech
          ? {
                ...values.Orbit,
                size: values["Orbit tech"].size,
                dotRadius: values["Orbit tech"].dotRadius,
                color: values["Orbit tech"].color,
                connect: true,
                connectMode: values["Orbit tech"].connectMode,
                lineColor: values["Orbit tech"].lineColor,
                lineOpacity: values["Orbit tech"].lineOpacity,
                lineWidth: values["Orbit tech"].lineWidth,
            }
          : values.Orbit
    // Orbit: the box the ellipse (and the dot on it) fits in, before tilt, px
    const orbitW = orbit.particles ? 2 * orbit.cloudRadius + orbit.size : 2 * orbit.radiusX + orbit.size
    const orbitH = orbit.particles ? 2 * orbit.cloudRadius + orbit.size : 2 * orbit.radiusY + orbit.size
    // each path's tilt, and whether it's turned the other way (its dot then mirrors the others)
    const orbitCount = Math.max(1, Math.round(orbit.paths))
    const orbitPer = Math.max(1, Math.round(orbit.dotsPerPath)) // dots on each path
    const orbitPaths = Array.from({ length: orbitCount }, (_, i) => {
        const tilt =
            orbitCount === 1
                ? orbit.tilt
                : orbit.spread === "Even"
                  ? orbit.tilt + (i * 180) / orbitCount
                  : -orbit.tilt + (i * 2 * orbit.tilt) / (orbitCount - 1)
        // Fan: the first half of the paths mirror the second (even at tilt 0); Even: every other
        const mirrored = orbit.spread === "Even" ? i % 2 === 1 : i < (orbitCount - 1) / 2
        if (orbit.particles) {
            // a fixed random ellipse inside the cloud: long radius 35-100% of it, short one
            // 15-65% of that; any turn; its own start, direction and speed
            const R = orbit.cloudRadius
            const rx = R * (0.35 + 0.65 * seeded(i, 21))
            return {
                tilt: seeded(i, 22) * 180,
                mirrored: seeded(i, 23) < 0.5,
                rx,
                ry: rx * (0.15 + 0.5 * seeded(i, 24)),
                start: seeded(i, 25) * 360,
                speed: 1 + orbit.speedSpread * (seeded(i, 26) * 2 - 1),
                size: orbit.size,
            }
        }
        return { tilt, mirrored, rx: orbit.radiusX, ry: orbit.radiusY, start: orbit.start, speed: 1, size: orbit.size }
    })
    // the variant's own scale: the animation drawn k times its design size, the word as is
    const k = isShuffle ? shuf.scale : isOrbitV2 ? v2.scale : isOrbitTech ? values["Orbit tech"].scale : values.Orbit.scale
    const grid = isShuffle ? shufBox : orbitW // the animation's design width
    const gridH = isOrbit ? orbitH : isShuffle ? shufBoxH : grid // and height
    const label = values.Label
    const fontFamily = label.font === "Geist Mono" ? '"Geist Mono", ui-monospace, monospace' : "Geist, sans-serif"
    const font = `${label.weight} ${label.size}px ${label.font === "Geist Mono" ? '"Geist Mono"' : "Geist"}`
    const wordShown = taskPhase ? (taskPhase === "search" ? task.searchText : taskPhase === "done" && task.doneText ? task.doneText : task.writeText) : label.text
    // room for the widest word it shows, so the loader keeps its size when the word changes
    const textW = Math.max(
        useTextWidth(label.show && !taskOn ? label.text : "", font, label.letterSpacing * label.size),
        useTextWidth(label.show && taskOn ? task.searchText : "", font, label.letterSpacing * label.size),
        useTextWidth(label.show && taskOn ? task.writeText : "", font, label.letterSpacing * label.size),
        useTextWidth(label.show && taskEnds ? task.doneText : "", font, label.letterSpacing * label.size),
    )
    // the whole loader in px at its natural size: the animation, the gap and the word
    const wordRoom = label.show && (taskOn || label.text) ? label.gap + textW : 0 // px the word takes, with its gap
    const centreAnim = label.centreOn === "Animation" && wordRoom > 0
    const base = grid * k + wordRoom * (centreAnim ? 2 : 1)
    const word = useRef<HTMLSpanElement>(null)
    const sh = values.Shimmer
    const reduced = useReducedMotion()

    // Shuffle: every stepMs a new random set of dots is lit (never the same set twice in a row)
    const shufDots = useRef<(HTMLSpanElement | null)[]>([])
    // Neural's clusters still lit, so Water can take over from them (see the ramp)
    const shufBumps = useRef<Animation[]>([])
    useEffect(() => {
        if (!isShuffle) return
        if (!shufActive) {
            // no activity yet (or any more): every dot at rest
            shufDots.current.forEach((d) => d && (d.style.opacity = String(shuf.off)))
            return
        }
        const total = layout.spots.length
        const cells = Array.from({ length: total }, (_, i) => i) // the dots in use
        const anyCell = () => cells[Math.floor(Math.random() * cells.length)]
        const k = Math.min(cells.length, Math.max(1, Math.round(shuf.active)))
        const pick = (): number[] => {
            if (shuf.shape === "Scattered") {
                const all = [...cells]
                for (let i = all.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1))
                    ;[all[i], all[j]] = [all[j], all[i]]
                }
                return all.slice(0, k)
            }
            // Connected: grow from a random dot, each time adding a random free neighbour
            const set = [anyCell()]
            while (set.length < k) {
                const free = new Set<number>()
                for (const i of set) for (const j of layout.adj[i]) if (!set.includes(j)) free.add(j)
                const options = [...free]
                if (!options.length) break
                set.push(options[Math.floor(Math.random() * options.length)])
            }
            return set
        }
        // Crawl: drop one lit dot (one whose loss keeps the rest touching) and light a free
        // neighbour of the rest, so the shape moves one dot at a time
        const neighbours = (i: number) => layout.adj[i]
        const joined = (set: number[]) => {
            if (set.length < 2) return true
            const seen = new Set([set[0]])
            const queue = [set[0]]
            while (queue.length) for (const j of neighbours(queue.pop()!)) if (set.includes(j) && !seen.has(j)) seen.add(j), queue.push(j)
            return seen.size === set.length
        }
        const crawl = (prev: number[]): number[] => {
            const order = [...prev].sort(() => Math.random() - 0.5)
            for (const out of order) {
                const rest = prev.filter((i) => i !== out)
                if (shuf.shape === "Connected" && !joined(rest)) continue
                const free = [...new Set(rest.flatMap(neighbours))].filter((i) => !prev.includes(i))
                if (free.length) return [...rest, free[Math.floor(Math.random() * free.length)]]
            }
            return pick()
        }
        // Slices (Speaker): the six slices light one after another round the hexagon; the lead
        // comes up over sliceFadeMs, the ones behind fade out over sliceTrail slices. Sampled
        // over one round and played on repeat (the middle dot stays at rest). As the writing
        // part of the task it takes over from what searching left, and ends like Water: one
        // last faster round, every dot filling up, then (loop) clearing back to rest
        if (shufTransition === "Slices") {
            const per = 24 // samples per slice
            const steps = per * 6
            const dur = spk.sliceMs * 6
            const span2 = shuf.on - shuf.off
            const smooth = (v: number) => {
                const u = Math.min(1, Math.max(0, v))
                return u * u * (3 - 2 * u)
            }
            const spots = layout.spots
            const far = Math.max(0.01, ...spots.map((p) => Math.hypot(p.x, p.y)))
            // the slice's place in the round (clockwise: the other way round the angles), and
            // (stagger) how far behind its slice's start the dot lights
            const radar = spk.sweep === "Radar"
            const mineOf = (i: number) => {
                const sl = spots[i]?.slice ?? -1
                if (sl < 0) return -1
                const stag = spk.sliceStagger * (Math.hypot(spots[i].x, spots[i].y) / far)
                if (radar) {
                    // the dot's own angle, in sixths of a turn from the top, the sweep's way round
                    const a = (Math.atan2(-spots[i].y, spots[i].x) * 180) / Math.PI // up = +, anticlockwise
                    const turn = spk.sliceDir === "Clockwise" ? 90 - a : a - 90
                    return ((((turn % 360) + 360) % 360) / 60 + stag) % 6
                }
                return (spk.sliceDir === "Clockwise" ? (6 - sl) % 6 : sl) + stag
            }
            const wetAt = (i: number, lead: number) => {
                const mine = mineOf(i)
                if (mine < 0) return 0
                const since = (((lead - mine) % 6) + 6) % 6 // slices since the lead reached it
                const up = smooth((since * spk.sliceMs) / Math.max(1, spk.sliceFadeMs))
                // Radar: full only as the line passes, then straight into the trail
                const hold = radar ? 0 : 1
                const down = since <= hold ? 1 : spk.sliceTrail > 0 ? 1 - smooth((since - hold) / spk.sliceTrail) : 0
                return Math.min(up, down)
            }
            const dotsNow = shufDots.current.slice(0, total)
            // the handover: from what each dot shows now (Neural's clusters) to the round
            const from = dotsNow.map((dot) => (dot ? Number(getComputedStyle(dot).opacity) : shuf.off))
            shufBumps.current.splice(0).forEach((a) => a.cancel())
            const hand = taskOn && !reduced ? 350 : 0
            const loops: (Animation | null)[] = []
            const anims = dotsNow.flatMap((dot, i) => {
                if (!dot) return []
                const out: Animation[] = []
                if (hand)
                    out.push(dot.animate([{ opacity: from[i] }, { opacity: shuf.off + span2 * wetAt(i, 0) }], { duration: hand, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }))
                if (mineOf(i) < 0) return out
                const loop = dot.animate(
                    Array.from({ length: steps + 1 }, (_, f) => ({ opacity: shuf.off + span2 * wetAt(i, f / per) })),
                    { duration: dur, iterations: Infinity, delay: hand },
                )
                loops[i] = loop
                out.push(loop)
                return out
            })
            let endTimer = 0
            const ends: Animation[] = []
            if (taskEnds) {
                endTimer = window.setTimeout(() => {
                    const at = loops.find(Boolean)?.effect?.getComputedTiming().progress
                    const lead0 = (at ?? 0) * 6
                    const now = dotsNow.map((dot) => (dot ? Number(getComputedStyle(dot).opacity) : shuf.off))
                    anims.forEach((a) => a.cancel())
                    const lap = reduced ? 0 : task.lapMs
                    const fill = reduced ? 0 : task.fillMs
                    const total2 = Math.max(1, lap + fill)
                    // one more round, speeding up from the round's pace
                    const v0 = Math.min(6 / Math.max(1, lap), 6 / dur) // slices per ms
                    const sAt = (u: number) => v0 * lap * u + (6 - v0 * lap) * u * u
                    const v1 = lap ? (v0 * lap + 2 * (6 - v0 * lap)) / lap : 0
                    const leadEnd = lead0 + 6
                    // the fill: when each dot starts, 0..1 of the fill's spread
                    const maxEdge = Math.max(0.01, ...spots.map((p) => p.edge))
                    const order = spots.map((p, i) => {
                        if (task.fillFrom === "Together") return 0
                        if (task.fillFrom === "Rim in") return Math.min(1, p.edge / maxEdge)
                        const mine = mineOf(i)
                        const behind = mine < 0 ? 3 : (((leadEnd - mine) % 6) + 6) % 6 // the lead's slice first
                        return Math.min(1, (0.7 * Math.min(behind, 6 - behind)) / 3 + (0.3 * p.edge) / maxEdge)
                    })
                    const spread = 0.6
                    const lapFrames = lap ? 48 : 0
                    const fillFrames = fill ? 30 : 0
                    dotsNow.forEach((dot, i) => {
                        if (!dot) return
                        const frames: Keyframe[] = []
                        for (let j = 0; j <= lapFrames; j++) {
                            const u = j / lapFrames
                            const v = shuf.off + span2 * wetAt(i, lead0 + sAt(u))
                            const blend = smooth((u * lap) / 150)
                            frames.push({ opacity: now[i] + (v - now[i]) * blend, offset: (u * lap) / total2 })
                        }
                        for (let j = lapFrames ? 1 : 0; j <= fillFrames; j++) {
                            const u = j / fillFrames
                            const r = smooth((u - order[i] * spread) / (1 - spread))
                            const base = lapFrames ? shuf.off + span2 * wetAt(i, leadEnd + v1 * u * fill) : now[i]
                            frames.push({ opacity: base + (shuf.on - base) * r, offset: (lap + u * fill) / total2 })
                        }
                        if (frames.length < 2) frames.unshift({ opacity: now[i] })
                        frames[frames.length - 1] = { opacity: shuf.on, offset: 1 }
                        ends.push(dot.animate(frames, { duration: total2, fill: "forwards" }))
                    })
                    if (!task.loop) return
                    // ready for the next prompt: back to rest one after another (as Water)
                    cells.forEach((i) => {
                        const dot = dotsNow[i]
                        if (!dot) return
                        const e = spots[i].edge / maxEdge
                        const at2 = task.clearOrder === "Random" ? Math.random() : task.clearOrder === "Rim in" ? e : 1 - e
                        ends.push(
                            dot.animate([{ opacity: shuf.on }, { opacity: shuf.off }], {
                                duration: reduced ? 1 : task.clearFadeMs,
                                delay: total2 + task.holdMs + Math.min(1, Math.max(0, at2)) * task.clearMs,
                                easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                                fill: "forwards",
                            }),
                        )
                    })
                }, task.writeMs)
            }
            return () => {
                clearTimeout(endTimer)
                anims.forEach((a) => a.cancel())
                ends.forEach((a) => a.cancel())
            }
        }
        // Water: each dot's opacity worked out over one loop (sampled) and played on repeat
        if (shufTransition === "Water") {
            const samples = 96
            const rows = layout.h + 1 // Rock: the height in rows
            const level = (k / total) * rows // Rock: rows of water when level (k dots' worth)
            const smooth = (v: number) => {
                const u = Math.min(1, Math.max(0, v))
                return u * u * (3 - 2 * u)
            }
            // Around: "down" turns round once per sloshMs and the water lies along the lowest
            // edge, edgeMin to edgeMax dots deep: the depth wanders along the edge and over
            // time (two slow swells with random phases), so the band is never even
            // Random: a smooth wander made of a few slow swings with random phases; it loops
            // over 4 x sloshMs so the loop is long enough not to notice
            const random = shuf.aroundDir === "Random"
            const around = shuf.waterMotion === "Around"
            const span = around && random ? 4 : 1 // loop length in sloshMs
            const steps = samples * span
            const dur = shuf.sloshMs * span
            const ph = Array.from({ length: 6 }, () => Math.random() * 2 * Math.PI)
            const wander = (t: number) => 2.4 * Math.sin(t + ph[0]) + 1.3 * Math.sin(2 * t + ph[1]) + 0.8 * Math.sin(3 * t + ph[2]) + 0.5 * Math.sin(5 * t + ph[3])
            const lo = Math.min(shuf.edgeMin, shuf.edgeMax)
            const hi = Math.max(shuf.edgeMin, shuf.edgeMax)
            const pos = layout.spots.map((p) => ({ x: p.x, y: -p.y })) // up is +
            // how far in from the outer edge each dot is, in dots (0 = on the edge): from the
            // disc's rim, or the square's sides
            const edge = layout.spots.map((p) => p.edge)
            const rim = Math.max(...edge) // the deepest dot, in dots from the edge
            // wet[f][i]: how much under water dot i is at sample f; behindAt[f][i]: degrees
            // behind the band's middle (- = ahead of it), for the band growing in
            const behindAt: number[][] = []
            const headAt: number[] = [] // the band's middle, in radians, per sample
            const wet: number[][] = Array.from({ length: steps + 1 }, (_, f) => {
                const t = (f / samples) * 2 * Math.PI // the ripple and swells keep their own pace
                if (around) {
                    const loop = (f / steps) * 2 * Math.PI // 0..2π over the whole loop
                    const turnAt = (l: number) => (random ? wander(l) : l * (shuf.aroundDir === "Clockwise" ? -1 : 1))
                    const turn = turnAt(loop)
                    // which way the head is going (+1 anticlockwise), so the trail falls behind it
                    const way = Math.sign(turnAt(loop + 0.01) - turnAt(loop - 0.01)) || 1
                    const head = turn - Math.PI / 2 // the angle of "down": the middle of the band
                    behindAt[f] = []
                    headAt[f] = head
                    return pos.map((c, i) => {
                        const angle = Math.atan2(c.y, c.x)
                        // degrees from the band's middle, + behind it, - ahead of it
                        let off = (angle - head) * (180 / Math.PI)
                        off = (((off % 360) + 540) % 360) - 180
                        const behind = -way * off
                        behindAt[f][i] = behind
                        const half = shuf.arc / 2
                        const reach =
                            behind < -half
                                ? smooth((behind + half) / 25 + 1) // the front edge: short and soft
                                : behind <= half
                                  ? 1
                                  : shuf.trail > 0
                                    ? 1 - smooth((behind - half) / shuf.trail) // the tail fading out
                                    : smooth((half - behind) / 25 + 1)
                        const swell = 0.6 * Math.sin(angle * 2 + ph[4] + t) + 0.4 * Math.sin(angle * 5 + ph[5] - 2 * t)
                        const deep = lo + (hi - lo) * (0.5 + 0.5 * swell) // this spot's depth, in dots
                        const ripple = shuf.ripple * Math.sin(angle * 3 - 3 * t)
                        // the tail thins as it fades, the band keeps its depth along the arc
                        return reach * smooth((deep * (0.4 + 0.6 * reach) - edge[i] + ripple) / shuf.soft + 0.5)
                    })
                }
                // Rock: the glass tips from side to side; a level (from active) that tilts
                const slope = (shuf.tilt / (rows / 2)) * (Math.sin(t) + 0.18 * Math.sin(2 * t + 0.6))
                return pos.map((c) => {
                    const fromBottom = c.y + rows / 2
                    const surface = level + slope * c.x + shuf.ripple * Math.sin((2 * Math.PI * c.x) / rows - 2 * t)
                    return smooth((surface - fromBottom) / shuf.soft + 0.5)
                })
            })
            // the water comes in over rampMs (from the resting dots, or what Neural left), an
            // added animation that takes away a shrinking part of the water
            const msPer = dur / steps
            const rampSteps = Math.min(steps, Math.ceil(shuf.rampMs / msPer))
            const ease = (u: number) => smooth(u)
            // each dot as it is right now (resting, or lit by a Neural cluster)
            const dotsNow = shufDots.current.slice(0, total)
            const from = dotsNow.map((dot) => (dot ? Number(getComputedStyle(dot).opacity) : shuf.off))
            shufBumps.current.splice(0).forEach((a) => a.cancel())
            // where the water starts: the middle of the band on the rim at the loop's start
            const turn0 = around ? (random ? wander(0) : 0) : 0
            const head0 = turn0 - Math.PI / 2
            const way0 = around && random ? Math.sign(wander(0.01) - wander(-0.01)) || 1 : shuf.aroundDir === "Clockwise" ? -1 : 1
            // the band's front: where its full (100%) dots begin, half the arc ahead of its middle
            const front0 = head0 + way0 * ((shuf.arc / 2) * Math.PI) / 180
            // the outer dot nearest that direction, half a dot in
            const outer = cells.filter((i) => edge[i] < 0.5)
            const turnTo = (i: number) => Math.abs(Math.atan2(Math.sin(Math.atan2(pos[i].y, pos[i].x) - front0), Math.cos(Math.atan2(pos[i].y, pos[i].x) - front0)))
            const tip = outer.reduce((b, i) => (turnTo(i) < turnTo(b) ? i : b), outer[0] ?? 0)
            const tipR = Math.max(0.01, Math.hypot(pos[tip].x, pos[tip].y))
            const target = around ? { x: pos[tip].x * (1 - 0.5 / tipR), y: pos[tip].y * (1 - 0.5 / tipR) } : { x: 0, y: -(layout.h / 2 - 1) }
            // the gather: the lit dots all travel to the target and merge there; only when
            // something is lit (coming from Neural)
            const lit = from.map((o) => Math.max(0, o - shuf.off))
            const litSum = lit.reduce((a, b) => a + b, 0)
            const gather = !reduced && around && litSum > 0.3 && shuf.gatherMs > 0 ? shuf.gatherMs : 0
            const gatherFrames = 40
            // every lit dot travels to the target itself: each is a soft spot (its own strength)
            // that moves from where it is to the target, spreading from one dot to gatherSize;
            // a dot shows the strongest spot over it, so they merge into one blob on arrival
            const span2 = shuf.on - shuf.off
            const movers = cells
                .map((i) => ({ i, w: Math.min(1, Math.max(0, (from[i] - shuf.off) / Math.max(0.01, span2))) }))
                .filter((m) => m.w > 0.03)
            const far = Math.max(0.01, ...movers.map((m) => Math.hypot(pos[m.i].x - target.x, pos[m.i].y - target.y)))
            const atGather = (i: number, u: number) => {
                let best = 0
                for (const m of movers) {
                    // the ones furthest away set off first, so they all arrive together
                    const lead = 0.25 * (1 - Math.hypot(pos[m.i].x - target.x, pos[m.i].y - target.y) / far)
                    const e = ease(Math.min(1, Math.max(0, (u - lead) / (1 - lead))))
                    const cx = pos[m.i].x + (target.x - pos[m.i].x) * e
                    const cy = pos[m.i].y + (target.y - pos[m.i].y) * e
                    const sd = 0.45 + (shuf.gatherSize - 0.45) * e
                    const d2 = (pos[i].x - cx) ** 2 + (pos[i].y - cy) ** 2
                    best = Math.max(best, (m.w + (1 - m.w) * e) * Math.exp(-d2 / (2 * sd * sd)))
                }
                return shuf.off + span2 * Math.min(1, best)
            }
            const start = gather ? dotsNow.map((_, i) => atGather(i, 1)) : from
            // the band grows out of the blob: at first only its front is there (where the blob
            // landed), then it lengthens backwards as the front moves on, so its tail end stays
            // near the landing spot until the whole band and trail are out
            // the band only covers ground its front has passed since the blob landed: the lit
            // part runs from the landing spot to the front, until it is the full band and trail
            const half = shuf.arc / 2
            const moved: number[] = [0] // degrees the band has travelled, per sample
            for (let f = 1; f <= steps; f++) {
                let d = ((headAt[f] ?? 0) - (headAt[f - 1] ?? 0)) * (180 / Math.PI)
                d = (((d % 360) + 540) % 360) - 180
                moved[f] = moved[f - 1] + Math.abs(d)
            }
            const sweeping = around && gather > 0
            const full = shuf.arc + shuf.trail
            const sweepSteps = sweeping ? moved.findIndex((m) => m >= full) : -1
            const grow = (f: number, i: number, r: number) =>
                sweeping ? smooth((-half + moved[f] + 15 - behindAt[f][i]) / 20 + 0.5) : ease(r)
            const growSteps = sweeping ? (sweepSteps < 0 ? steps : sweepSteps) : rampSteps
            const loops: (Animation | null)[] = []
            const anims = dotsNow.flatMap((dot, i) => {
                if (!dot) return []
                const v = (f: number) => (shuf.on - shuf.off) * wet[f][i]
                const out: Animation[] = []
                if (gather)
                    out.push(
                        dot.animate(
                            Array.from({ length: gatherFrames + 1 }, (_, f) => ({ opacity: atGather(i, f / gatherFrames) })),
                            { duration: gather },
                        ),
                    )
                const loop = dot.animate(
                    wet.map((_, f) => ({ opacity: shuf.off + v(f) })),
                    { duration: dur, iterations: Infinity, delay: gather },
                )
                loops[i] = loop
                out.push(loop)
                if (!growSteps || reduced) return out
                out.push(
                    dot.animate(
                        Array.from({ length: growSteps + 1 }, (_, f) => {
                            const r = f / growSteps
                            const water = shuf.off + v(f)
                            const grown = shuf.off + v(f) * grow(f, i, r) // the band as far as it has grown
                            // what the dot showed at the switch (the blob) gives way quickly to the grown band
                            const blend = ease(Math.min(1, (f * msPer) / Math.max(1, sweeping ? 250 : shuf.rampMs / 3)))
                            const shown = start[i] + (grown - start[i]) * blend
                            return { opacity: shown - water, offset: r }
                        }),
                        { duration: growSteps * msPer, composite: "add", delay: gather },
                    ),
                )
                return out
            })
            // the end (Search, write, done): after writeMs, one last lap that speeds up from the
            // band's pace, then every dot fills up to on
            let endTimer = 0
            const ends: Animation[] = []
            if (taskEnds) {
                endTimer = window.setTimeout(() => {
                    const at = loops.find(Boolean)?.effect?.getComputedTiming().progress
                    const f0 = (at ?? 0) * steps // where the loop is, in samples
                    const now = dotsNow.map((dot) => (dot ? Number(getComputedStyle(dot).opacity) : shuf.off))
                    anims.forEach((a) => a.cancel())
                    const lap = reduced ? 0 : task.lapMs
                    const fill = reduced ? 0 : task.fillMs
                    const total2 = Math.max(1, lap + fill)
                    // the lap: from the loop's speed (samples per ms) speeding up, one full turn
                    const S = samples
                    const v0 = Math.min(S / Math.max(1, lap), steps / dur)
                    const sAt = (u: number) => v0 * lap * u + (S - v0 * lap) * u * u
                    const wetAt = (s: number, i: number) => {
                        const x = (((f0 + s) % steps) + steps) % steps
                        const a = Math.floor(x)
                        const b = x - a
                        return wet[a][i] * (1 - b) + wet[Math.min(steps, a + 1)][i] * b
                    }
                    // the fill: when each dot starts filling, 0..1 of the fill's spread
                    const headEnd = around ? Math.atan2(Math.sin(headAt[Math.round(f0) % steps] ?? 0), Math.cos(headAt[Math.round(f0) % steps] ?? 0)) : 0
                    const order = dotsNow.map((_, i) => {
                        if (task.fillFrom === "Together") return 0
                        const inward = edge[i] / Math.max(0.01, rim)
                        if (task.fillFrom === "Rim in") return Math.min(1, inward)
                        let d = Math.abs(Math.atan2(pos[i].y, pos[i].x) - headEnd)
                        d = Math.min(d, 2 * Math.PI - d) / Math.PI
                        return Math.min(1, 0.7 * d + 0.3 * inward)
                    })
                    const spread = 0.6 // part of fillMs over which the dots start
                    const lapFrames = lap ? 48 : 0
                    const fillFrames = fill ? 30 : 0
                    dotsNow.forEach((dot, i) => {
                        if (!dot) return
                        const frames: Keyframe[] = []
                        for (let j = 0; j <= lapFrames; j++) {
                            const u = j / lapFrames
                            const water = shuf.off + (shuf.on - shuf.off) * wetAt(sAt(u), i)
                            const blend = smooth((u * lap) / 150) // from what the dot showed, quickly
                            frames.push({ opacity: now[i] + (water - now[i]) * blend, offset: (u * lap) / total2 })
                        }
                        // while the dots fill, the band keeps going at the lap's end speed, so it
                        // never stops before it is covered
                        const v1 = lap ? (v0 * lap + 2 * (S - v0 * lap)) / lap : 0 // samples per ms
                        for (let j = lapFrames ? 1 : 0; j <= fillFrames; j++) {
                            const u = j / fillFrames
                            const r = smooth((u - order[i] * spread) / (1 - spread))
                            const base = lapFrames ? shuf.off + (shuf.on - shuf.off) * wetAt(S + v1 * u * fill, i) : now[i]
                            frames.push({ opacity: base + (shuf.on - base) * r, offset: (lap + u * fill) / total2 })
                        }
                        if (frames.length < 2) frames.unshift({ opacity: now[i] })
                        frames[frames.length - 1] = { opacity: shuf.on, offset: 1 }
                        ends.push(dot.animate(frames, { duration: total2, fill: "forwards" }))
                    })
                    if (!task.loop) return
                    // ready for the next prompt: after holdMs every dot fades back to rest, one
                    // after another, and stays there (the next search takes over from rest)
                    const inner = Math.max(0.01, rim)
                    const clearAt = cells.map((i) =>
                        task.clearOrder === "Random" ? Math.random() : task.clearOrder === "Rim in" ? edge[i] / inner : 1 - edge[i] / inner,
                    )
                    cells.forEach((i, n) => {
                        const dot = dotsNow[i]
                        if (!dot) return
                        const delay = total2 + task.holdMs + Math.min(1, Math.max(0, clearAt[n])) * task.clearMs
                        ends.push(
                            dot.animate([{ opacity: shuf.on }, { opacity: shuf.off }], {
                                duration: reduced ? 1 : task.clearFadeMs,
                                delay,
                                easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                                fill: "forwards",
                            }),
                        )
                    })
                }, task.writeMs) // from the switch to writing, the gather included
            }
            return () => {
                clearTimeout(endTimer)
                anims.forEach((a) => a.cancel())
                ends.forEach((a) => a.cancel())
            }
        }
        // Neural: overlapping clusters, each an opacity bump added on top of the resting dots
        if (shufTransition === "Neural") {
            const bump = shuf.on - shuf.off
            let prev: number[] = []
            let fireTimer = 0
            const live = shufBumps.current
            const grow = (seed: number) => {
                const set = [seed]
                while (set.length < k) {
                    const free = [...new Set(set.flatMap(neighbours))].filter((i) => !set.includes(i))
                    if (!free.length) break
                    set.push(free[Math.floor(Math.random() * free.length)])
                }
                return set
            }
            const fire = () => {
                // next to the last cluster, or anywhere
                const near = prev.length && Math.random() < shuf.nearby ? [...new Set(prev.flatMap(neighbours))] : []
                const seed = near.length ? near[Math.floor(Math.random() * near.length)] : anyCell()
                const cells = shuf.shape === "Scattered" ? pick() : grow(seed)
                prev = cells
                for (const i of cells) {
                    const dot = shufDots.current[i]
                    if (!dot) continue
                    const a = dot.animate(
                        [
                            { opacity: 0, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
                            { opacity: bump, offset: shuf.rise, easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
                            { opacity: 0 },
                        ],
                        { duration: shuf.life, composite: "add" },
                    )
                    live.push(a)
                    a.finished.then(() => live.includes(a) && live.splice(live.indexOf(a), 1)).catch(() => {})
                }
                const wait = shuf.stepMs * (1 + shuf.jitter * (Math.random() * 2 - 1))
                fireTimer = window.setTimeout(fire, Math.max(20, wait))
            }
            // resting state: all dots at off (the bumps are animations, so CSS fades don't touch them)
            shufDots.current.slice(0, total).forEach((d) => d && (d.style.opacity = String(shuf.off)))
            fire()
            // the clusters still lit finish on their own (at most life ms), so a switch to
            // Water blends instead of cutting them off
            return () => clearTimeout(fireTimer)
        }
        let last = ""
        let current: number[] = []
        let timer = 0
        const step = () => {
            let next = shufTransition === "Crawl" && current.length === k ? crawl(current) : pick()
            for (let tries = 0; tries < 8 && [...next].sort().join() === last; tries++) next = pick()
            last = [...next].sort().join()
            current = next
            const lit = new Set(next)
            shufDots.current.slice(0, total).forEach((dot, i) => {
                if (dot) dot.style.opacity = String(lit.has(i) ? shuf.on : shuf.off)
            })
            timer = window.setTimeout(step, shuf.stepMs)
        }
        step()
        return () => clearTimeout(timer)
    }, [isShuffle, shufActive, layout, spk.sliceMs, spk.sliceTrail, spk.sliceFadeMs, spk.sliceDir, spk.sliceStagger, spk.sweep, taskOn, shuf.active, shuf.shape, shuf.stepMs, shuf.on, shuf.off, shufTransition, shuf.sloshMs, shuf.tilt, shuf.ripple, shuf.soft, shuf.edgeMin, shuf.edgeMax, shuf.arc, shuf.trail, shuf.rampMs, shuf.gatherMs, shuf.gatherSize, shuf.waterMotion, shuf.aroundDir, shuf.life, shuf.rise, shuf.nearby, shuf.jitter, taskEnds, task.writeMs, task.lapMs, task.fillMs, task.fillFrom, task.loop, task.holdMs, task.clearMs, task.clearFadeMs, task.clearOrder, cycle, run])

    // Orbit twinkle: each dot's own slow fade up and down, on top of everything else (on the
    // filter's opacity, so it doesn't fight the coming in and going out, which use opacity)
    useEffect(() => {
        if (!isOrbit || !orbit.twinkle) return
        const list = orbitDots.current.slice(0, orbitCount * orbitPer)
        const anims = list.flatMap((dot, n) => {
            if (!dot) return []
            const duration = orbit.twinkleMs * (1 + orbit.twinkleSpread * (seeded(n, 31) * 2 - 1))
            return [
                dot.animate(
                    [
                        { filter: `opacity(${orbit.twinkleHigh})`, easing: SINE },
                        { filter: `opacity(${orbit.twinkleLow})`, easing: SINE },
                        { filter: `opacity(${orbit.twinkleHigh})` },
                    ],
                    { duration, delay: -seeded(n, 32) * duration, iterations: Infinity },
                ),
            ]
        })
        return () => anims.forEach((a) => a.cancel())
    }, [isOrbit, orbit.twinkle, orbit.twinkleLow, orbit.twinkleHigh, orbit.twinkleMs, orbit.twinkleSpread, orbitCount, orbitPer, run])

    // Orbit: in at the start point, along the ellipse, out at the end point, pause, repeat
    const orbitDots = useRef<(HTMLSpanElement | null)[]>([])
    const orbitInner = useRef<(HTMLSpanElement | null)[]>([]) // the dot inside each (intro and outro)
    // Orbit intro and outro: each dot grows in (and shrinks out) on the separate scale property
    // with a fade, one after another, so it adds to whatever the dots are already doing
    const intro = values.Intro
    const [shownNow, setShownNow] = useState(intro.visible)
    useEffect(() => setShownNow(intro.visible), [intro.visible])
    // demo: flip between in and out on its own
    useEffect(() => {
        if ((!isOrbit && !isShuffle) || !intro.demo) return
        const t = window.setTimeout(() => setShownNow((v) => !v), shownNow ? intro.holdMs : intro.gapMs)
        return () => clearTimeout(t)
    }, [isOrbit, isShuffle, intro.demo, intro.holdMs, intro.gapMs, shownNow])

    // Shuffle intro: every resting dot pops in one after another (growing on the scale property,
    // fading on the filter's opacity, so its own opacity stays free for the activity); when the
    // last is in, the activity starts. Outro: the activity stops, then the dots go the same way
    useEffect(() => {
        if (!isShuffle) return
        const list = shufDots.current.slice(0, layout.spots.length).filter((d): d is HTMLSpanElement => !!d)
        const key = (d: HTMLSpanElement) => {
            const i = shufDots.current.indexOf(d)
            const { x, y } = layout.spots[i]
            if (intro.order === "Top to bottom") return Math.round(y * 10) * 1000 + x
            if (intro.order === "Left to right") return Math.round(x * 10) * 1000 + y
            if (intro.order === "From centre") return Math.hypot(x, y) * 100 + Math.atan2(y, x)
            return i
        }
        list.sort((a, b) => key(a) - key(b))
        const curve = (v: unknown, fallback: number) => {
            const t = v as { type?: string; duration?: number; ease?: number[] }
            return {
                ms: (t?.duration ?? fallback) * 1000,
                css: t?.type === "easing" && t.ease?.length === 4 ? `cubic-bezier(${t.ease.join(", ")})` : "ease-out",
            }
        }
        let timer = 0
        let anims: Animation[] = []
        const gap = (total: number) => (list.length > 1 ? total / (list.length - 1) : 0)
        if (shownNow) {
            setShufActive(false)
            const c = curve(intro.in, 0.45)
            const step = gap(shuf.introMs)
            anims = list.map((d, n) =>
                d.animate(
                    [
                        { scale: intro.fromScale, filter: "opacity(0)" },
                        { scale: 1, filter: "opacity(1)" },
                    ],
                    { duration: c.ms, delay: n * step, easing: c.css, fill: "backwards" },
                ),
            )
            // the activity starts as the last dot lands
            timer = window.setTimeout(() => setShufActive(true), shuf.introMs + c.ms)
        } else {
            setShufActive(false)
            const c = curve(intro.out, 0.3)
            const order = intro.outOrder === "Reversed" ? [...list].reverse() : list
            const step = gap(shuf.outroMs)
            anims = order.map((d, n) =>
                d.animate(
                    [
                        { scale: 1, filter: "opacity(1)" },
                        { scale: intro.fromScale, filter: "opacity(0)" },
                    ],
                    { duration: c.ms, delay: n * step, easing: c.css, fill: "forwards" },
                ),
            )
        }
        return () => {
            clearTimeout(timer)
            anims.forEach((a) => a.cancel())
        }
    }, [isShuffle, shownNow, JSON.stringify([intro.in, intro.out]), shuf.introMs, shuf.outroMs, intro.outOrder, intro.order, intro.fromScale, layout, run])
    useEffect(() => {
        if (!isOrbit) return
        // (a beat later, once the movement has been set up this render, so the dots are
        // already in their places when their order is read; until then they're hidden)
        let anims: Animation[] = []
        let live = true
        const hide = orbitInner.current.slice(0, orbitCount * orbitPer).map((d) => d?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" }))
        queueMicrotask(() => {
        hide.forEach((h) => h?.cancel())
        if (!live) return
        // the inner dots, in the chosen order, by where each dot is right now
        const list = orbitInner.current.slice(0, orbitCount * orbitPer).filter((d): d is HTMLSpanElement => !!d)
        if (intro.order !== "Path order") {
            const at = new Map(list.map((d) => [d, d.parentElement!.getBoundingClientRect()]))
            const key = (d: HTMLSpanElement) => {
                const r = at.get(d)!
                return intro.order === "Top to bottom" ? r.top + r.height / 2 : r.left + r.width / 2
            }
            list.sort((a, b) => key(a) - key(b))
        }
        const curve = (v: unknown, fallback: number) => {
            const t = v as { type?: string; duration?: number; ease?: number[] }
            return {
                ms: (t?.duration ?? fallback) * 1000,
                css: t?.type === "easing" && t.ease?.length === 4 ? `cubic-bezier(${t.ease.join(", ")})` : "ease-out",
            }
        }
        anims = shownNow
            ? (() => {
                  const c = curve(intro.in, 0.45)
                  return list.map((d, i) =>
                      d.animate(
                          [
                              { scale: intro.fromScale, opacity: 0 },
                              { scale: 1, opacity: 1 },
                          ],
                          { duration: c.ms, delay: i * intro.inStagger, easing: c.css, fill: "backwards" },
                      ),
                  )
              })()
            : (() => {
                  const c = curve(intro.out, 0.3)
                  const order = intro.outOrder === "Reversed" ? [...list].reverse() : list
                  return order.map((d, i) =>
                      d.animate(
                          [
                              { scale: 1, opacity: 1 },
                              { scale: intro.fromScale, opacity: 0 },
                          ],
                          { duration: c.ms, delay: i * intro.outStagger, easing: c.css, fill: "forwards" },
                      ),
                  )
              })()
        })
        return () => {
            live = false
            hide.forEach((h) => h?.cancel())
            anims.forEach((a) => a.cancel())
        }
        // (the curves compared by value: their objects may be new on every render)
    }, [isOrbit, shownNow, JSON.stringify([intro.in, intro.out]), intro.inStagger, intro.outStagger, intro.outOrder, intro.order, intro.fromScale, orbitCount, orbitPer, run])

    // Orbit connect: every frame, where each dot is (in design px within the orbit box), drawn
    // as lines; the dots move by animation, so their places are read back from the page
    const orbitBox = useRef<HTMLDivElement>(null)
    // Orbit v2 cutout: the hole in the line follows the dot, read from the page every frame
    const cutoutOn = isOrbitV2 && v2.cutout && v2.showPath
    const cutoutId = `cutout-${useId().replace(/:/g, "")}`
    const cutoutHole = useRef<SVGCircleElement>(null)
    useEffect(() => {
        const box = orbitBox.current
        const hole = cutoutHole.current
        const dot = orbitDots.current[0]
        if (!cutoutOn || !box || !hole || !dot) return
        let frame = 0
        const follow = () => {
            frame = requestAnimationFrame(follow)
            const b = box.getBoundingClientRect()
            const r = dot.getBoundingClientRect()
            if (!b.width) return
            // no dot showing (between rounds, or before the intro): no gap either
            const inner = dot.firstElementChild as Element | null
            const shown = getComputedStyle(dot).opacity !== "0" && (!inner || getComputedStyle(inner).opacity !== "0")
            if (!shown) return void hole.setAttribute("cx", "-999")
            hole.setAttribute("cx", String(((r.left + r.width / 2 - b.left) / b.width) * orbitW))
            hole.setAttribute("cy", String(((r.top + r.height / 2 - b.top) / b.height) * orbitH))
        }
        follow()
        return () => cancelAnimationFrame(frame)
    }, [cutoutOn, orbitW, orbitH])
    const orbitLines = useRef<SVGPathElement>(null)
    useEffect(() => {
        const box = orbitBox.current
        const line = orbitLines.current
        if (!isOrbit || !orbit.connect || !box || !line) return
        let frame = 0
        const draw = () => {
            frame = requestAnimationFrame(draw)
            const b = box.getBoundingClientRect()
            if (!b.width) return
            const pts = orbitDots.current
                .slice(0, orbitCount * orbitPer)
                .filter((d): d is HTMLSpanElement => !!d && getComputedStyle(d).opacity !== "0" && getComputedStyle(d.firstElementChild as Element).opacity !== "0")
                .map((d) => {
                    const r = d.getBoundingClientRect()
                    return [((r.left + r.width / 2 - b.left) / b.width) * orbitW, ((r.top + r.height / 2 - b.top) / b.height) * orbitH]
                })
            if (pts.length < 2) return void line.setAttribute("d", "")
            let d = ""
            if (orbit.connectMode === "All") {
                for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) d += `M${pts[i][0]},${pts[i][1]}L${pts[j][0]},${pts[j][1]}`
            } else {
                // round the middle, so the shape never crosses itself
                const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length
                const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length
                const ring = [...pts].sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx))
                d = ring.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join("") + (ring.length > 2 ? "Z" : "")
            }
            line.setAttribute("d", d)
        }
        draw()
        return () => cancelAnimationFrame(frame)
    }, [isOrbit, orbit.connect, orbit.connectMode, orbitCount, orbitPer, orbitW, orbitH])
    useEffect(() => {
        const el = orbitDots.current[0]
        if (!isOrbit || !el) return
        const dir = orbit.direction === "Bottom to right" ? -1 : 1 // screen y points down
        const rad = (deg: number) => (deg * Math.PI) / 180
        // a point on an ellipse turned tiltDeg, as a move from the middle in % of the dot
        const at = (deg: number, tiltDeg: number = orbit.tilt, rx = orbit.radiusX, ry = orbit.radiusY, size = orbit.size) => {
            const tilt = rad(tiltDeg)
            const x = rx * Math.cos(rad(deg))
            const y = ry * Math.sin(rad(deg))
            const tx = x * Math.cos(tilt) - y * Math.sin(tilt)
            const ty = x * Math.sin(tilt) + y * Math.cos(tilt)
            // smaller behind: full size at the front (sin 1), 1 - depthSize at the very back
            const depth = 1 - (orbit.depthSize * (1 - Math.sin(rad(deg)))) / 2
            return `translate(${(tx / size) * 100}%, ${(ty / size) * 100}%) scale(${depth})`
        }
        const travel = Math.max(1, Math.round(orbit.laps) * 360 + orbit.sweep) // degrees in all
        const steps = Math.max(24, Math.ceil(travel / 5)) // straight segments, 5° each at most
        const angle = (k: number) => orbit.start + dir * travel * (k / steps)
        // time per segment: longer behind (top, sin < 0 as screen y points down), shorter in
        // front (bottom), so the dot slows down going round the back; and during the windup,
        // longer still while it gets up to speed (on the bezier)
        const curve = bezierAt(orbit.x1, orbit.y1, orbit.x2, orbit.y2)
        const windup = Math.min(orbit.windup, travel)
        // the keyframes for a dot whose angle at step k is angleOf(k): slower behind (top,
        // sin < 0 as screen y points down), faster in front, and slower still in the windup
        const build = (angleOf: (k: number) => number, tiltDeg: number = orbit.tilt, rx = orbit.radiusX, ry = orbit.radiusY, size = orbit.size) => {
            const dts = Array.from({ length: steps }, (_, k) => {
                const depth = 1 + orbit.depthSpeed * Math.sin(rad((angleOf(k) + angleOf(k + 1)) / 2))
                const gone = (travel * (k + 0.5)) / steps // degrees travelled at this segment
                const ramp = windup && gone < windup ? orbit.windStart + (1 - orbit.windStart) * Math.max(0, curve(gone / windup)) : 1
                return 1 / (depth * Math.max(0.01, ramp))
            })
            const totalT = dts.reduce((x, y) => x + y, 0)
            let acc = 0
            const path: Keyframe[] = Array.from({ length: steps + 1 }, (_, k) => {
                const offset = k === 0 ? 0 : k === steps ? 1 : (acc += dts[k - 1]) / totalT
                return { offset, transform: at(angleOf(k), tiltDeg, rx, ry, size) }
            })
            const angles = Array.from({ length: steps + 1 }, (_, k) => angleOf(k))
            return { path, totalT, angles, begin: path[0].transform as string, end: path[steps].transform as string }
        }
        // dot j of n on an ellipse rx x ry: the angle that's j/n of the way round from angle a,
        // measured along the ellipse (so the dots are evenly spaced, also where it's flat)
        const ringOf = (rx: number, ry: number) => {
            const N = 360
            const cum = [0]
            for (let d = 1; d <= N; d++) {
                const t = rad(d - 0.5)
                cum.push(cum[d - 1] + Math.hypot(rx * Math.sin(t), ry * Math.cos(t)))
            }
            const L = cum[N]
            const arcAt = (deg: number) => {
                const m = ((deg % 360) + 360) % 360
                const lo = Math.floor(m)
                return cum[lo] + (cum[Math.min(N, lo + 1)] - cum[lo]) * (m - lo)
            }
            const angleAtArc = (arc: number) => {
                const a = ((arc % L) + L) % L
                let lo = 0
                let hi = N
                while (hi - lo > 1) {
                    const mid = (lo + hi) >> 1
                    if (cum[mid] <= a) lo = mid
                    else hi = mid
                }
                return lo + (a - cum[lo]) / Math.max(1e-9, cum[hi] - cum[lo])
            }
            return (deg: number, j: number, n: number) => {
                if (j === 0) return deg
                const target = angleAtArc(arcAt(deg) + (j / n) * L)
                const m = ((deg % 360) + 360) % 360
                return deg + ((((target - m) % 360) + 360) % 360) // the same lap, j/n further on
            }
        }

        // every path's dot. A path turned the other way runs its angle backwards (180 - angle),
        // which makes its dot the mirror image of the dot on the path turned this way. All dots
        // keep the first one's timing, so they move in step and come in and go out together
        const one = build(angle)
        const dotsOn = orbitPaths.map(({ tilt, mirrored, rx, ry, start, size }, i) => {
            if (!orbitDots.current[i * orbitPer]) return []
            const mirrorMode = orbit.twinMotion === "Mirrored"
            // splitStart: this dot's half starts half a lap round
            const other = orbit.splitStart && orbitCount > 2 && (mirrorMode ? mirrored : i >= orbitCount / 2)
            const half = other ? 180 : 0
            const angleOf = mirrorMode
                ? mirrored
                    ? (k: number) => 180 - angle(k) + half
                    : (k: number) => angle(k) + half
                : (k: number) => angle(k) + i * orbit.twinOffset + half
            // (particles: each from its own start)
            const own = orbit.particles ? build((k) => angle(k) - orbit.start + start, tilt, rx, ry, size) : build(angleOf, tilt, rx, ry, size)
            // the path's lead dot and the rest of its ring, each j/n of the way round from it
            const ring = ringOf(rx, ry)
            return Array.from({ length: orbitPer }, (_, j) => {
                const dot = orbitDots.current[i * orbitPer + j]
                if (!dot) return null
                const path = own.path.map((f, k) => ({
                    offset: one.path[k].offset,
                    transform: j ? at(ring(own.angles[k], j, orbitPer), tilt, rx, ry, size) : f.transform,
                }))
                return { el: dot, ...own, path, begin: path[0].transform as string, end: path[path.length - 1].transform as string }
            })
        }).flat()
        // full speed: one segment is travel/steps degrees, lapMs per 360 of them
        const moveMs = (orbit.lapMs / 360) * (travel / steps) * one.totalT
        const els = dotsOn.filter((x): x is NonNullable<typeof x> => !!x)
        const each = (frames: (d: (typeof els)[number]) => Keyframe[], options: KeyframeAnimationOptions) =>
            els.map((d) => d.el.animate(frames(d), options))
        // Loop: every dot goes round its path for ever, one lap at a time (slower behind), the
        // dots on a path a fraction of a lap apart; each path starts where its lead dot would
        if (orbit.loop) {
            const lapSteps = 72
            const loops: Animation[] = []
            orbitPaths.forEach(({ tilt, mirrored, rx, ry, start, speed, size }, i) => {
                const mirrorMode = orbit.twinMotion === "Mirrored"
                const other = orbit.splitStart && orbitCount > 2 && (mirrorMode ? mirrored : i >= orbitCount / 2)
                // particles: their own start; half go round one way, half the other
                const s0 = orbit.particles
                    ? start
                    : (mirrorMode ? (mirrored ? 180 - orbit.start : orbit.start) : orbit.start + i * orbit.twinOffset) + (other ? 180 : 0)
                const sense = (orbit.particles ? mirrored : mirrorMode && mirrored) ? -dir : dir
                const a = (k: number) => s0 + sense * 360 * (k / lapSteps)
                const dts = Array.from({ length: lapSteps }, (_, k) => 1 / (1 + orbit.depthSpeed * Math.sin(rad((a(k) + a(k + 1)) / 2))))
                const total = dts.reduce((x, y) => x + y, 0)
                let acc = 0
                const frames: Keyframe[] = Array.from({ length: lapSteps + 1 }, (_, k) => ({
                    offset: k === 0 ? 0 : k === lapSteps ? 1 : (acc += dts[k - 1]) / total,
                    transform: at(a(k), tilt, rx, ry, size),
                }))
                const lap = ((orbit.lapMs / lapSteps) * total) / Math.max(0.1, speed) // ms for one lap
                // the rest of the ring: the same timing, each j/n of the way round (by distance)
                const ring = ringOf(rx, ry)
                for (let j = 0; j < orbitPer; j++) {
                    const dot = orbitDots.current[i * orbitPer + j]
                    if (!dot) continue
                    dot.style.opacity = "1"
                    const own = j ? frames.map((f, k) => ({ ...f, transform: at(ring(a(k), j, orbitPer), tilt, rx, ry, size) })) : frames
                    loops.push(dot.animate(own, { duration: lap, iterations: Infinity }))
                }
            })
            return () => {
                loops.forEach((x) => x.cancel())
                orbitDots.current.forEach((d) => d && (d.style.opacity = "")) // hidden again when not looping
            }
        }
        const popOut = orbit.popEasing.startsWith("cubic-bezier(0.34") ? "cubic-bezier(0.36, 0, 0.66, -0.56)" : "ease-in"
        let live = true
        let timer = 0
        const anims: Animation[] = []
        const cycle = async () => {
            if (!live) return
            anims.forEach((a) => a.cancel())
            anims.length = 0
            const inMs = reduced ? 0 : orbit.inMs
            // in, at the start point
            anims.push(
                ...each(
                    (d) => [
                        { transform: `${d.begin} scale(${orbit.inScale})`, opacity: 0 },
                        { transform: `${d.begin} scale(1)`, opacity: 1 },
                    ],
                    { duration: Math.max(inMs, 1), easing: orbit.popEasing, fill: "both" },
                ),
            )
            // along the ellipse: the whole move on the bezier (each segment straight)
            const moves = each((d) => (reduced ? [{ transform: d.begin }, { transform: d.begin }] : d.path), {
                duration: moveMs,
                delay: inMs,
                fill: "both",
            })
            anims.push(...moves)
            try {
                await moves[0].finished
            } catch {
                return
            }
            if (!live) return
            // out, at the end point
            const outs = each(
                (d) => [
                    { transform: `${d.end} scale(1)`, opacity: 1 },
                    { transform: `${d.end} scale(${orbit.inScale})`, opacity: 0 },
                ],
                { duration: Math.max(orbit.outMs, 1), easing: popOut, fill: "forwards" },
            )
            anims.push(...outs)
            try {
                await outs[0].finished
            } catch {
                return
            }
            if (live) timer = window.setTimeout(cycle, orbit.pause * 1000)
        }
        cycle()
        return () => {
            live = false
            clearTimeout(timer)
            anims.forEach((a) => a.cancel())
        }
    }, [isOrbit, orbit.radiusX, orbit.radiusY, orbit.tilt, orbit.start, orbit.sweep, orbit.laps, orbit.depthSpeed, orbit.depthSize, orbit.direction, orbit.lapMs, orbit.windup, orbit.windStart, orbit.x1, orbit.y1, orbit.x2, orbit.y2, orbit.inMs, orbit.outMs, orbit.inScale, orbit.popEasing, orbit.pause, orbit.size, orbit.paths, orbit.spread, orbit.twinMotion, orbit.twinOffset, orbit.splitStart, orbit.loop, orbit.dotsPerPath, orbit.particles, orbit.cloudRadius, orbit.speedSpread, reduced, run])

    // the shimmer: the word is painted with a gradient three times its width (word colour,
    // the band in the middle, word colour), slid across behind the letters
    // the word on screen lags the one it should be: on a change the old word blurs and fades
    // out, then the new one comes in out of the blur
    // a change of this blurs the word across (done without its own word stays as writing)
    const swapKey = String(taskPhase === "done" && !task.doneText ? "write" : taskPhase)
    const [shown, setShown] = useState({ text: wordShown, key: swapKey })
    const wordOut = useRef<Animation | null>(null)
    // the blur in screen px: the dial is at the word's design size
    const blurPx = () => label.wordBlur * (word.current ? parseFloat(getComputedStyle(word.current).fontSize) / label.size : 1)
    useEffect(() => {
        if (wordShown === shown.text && swapKey === shown.key) return
        const el = word.current
        const half = label.wordFadeMs / 2
        // only the switch between the loading word and the done word (or between the task's
        // parts) blurs; a new word from the panel just takes its place
        if (!el || reduced || !half || swapKey === shown.key) return void setShown({ text: wordShown, key: swapKey })
        const out = el.animate(
            [
                { opacity: 1, filter: "blur(0px)" },
                { opacity: 0, filter: `blur(${blurPx()}px)` },
            ],
            { duration: half, easing: "ease-in", fill: "forwards" },
        )
        wordOut.current = out
        out.finished.then(() => setShown({ text: wordShown, key: swapKey })).catch(() => {})
        return () => out.cancel()
    }, [wordShown, swapKey])
    const firstWord = useRef(true)
    useEffect(() => {
        if (firstWord.current) return void (firstWord.current = false)
        if (!wordOut.current) return
        wordOut.current.cancel()
        wordOut.current = null
        word.current?.animate(
            [
                { opacity: 0, filter: `blur(${blurPx()}px)` },
                { opacity: 1, filter: "blur(0px)" },
            ],
            { duration: label.wordFadeMs / 2, easing: "ease-out" },
        )
    }, [shown])
    // the done word stands still at full strength: no shimmer, the word colour at 100%
    const wordDone = shown.key === "done"
    const shimmering = sh.on && !reduced && !wordDone
    // the word fades in when it changes (loading word to done word and back)
    useEffect(() => {
        if (!shimmering || !word.current) return
        const a = word.current.animate(
            [
                { offset: 0, backgroundPosition: "100% 0", easing: sh.easing },
                { offset: Math.min(sh.sweep, 1), backgroundPosition: "0% 0" },
                { offset: 1, backgroundPosition: "0% 0" },
            ],
            { duration: sh.duration * 1000, iterations: Infinity },
        )
        return () => a.cancel()
    }, [shimmering, sh.duration, sh.sweep, sh.easing, shown.text, label.show, run])
    const band = (sh.width / 3) * 50 // half the band, in % of the gradient
    const wordColor = wordDone ? label.color : `color-mix(in srgb, ${label.color} ${label.opacity * 100}%, transparent)`

    // Orbit: one path (faint) and its dot
    const orbitLayer = (i: number, { tilt, rx, ry, size }: (typeof orbitPaths)[number]) => (
        <div key={i} style={{ position: "absolute", inset: 0 }}>
            {orbit.showPath && (
                <svg viewBox={`0 0 ${orbitW} ${orbitH}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }} aria-hidden>
                    {cutoutOn && i === 0 && (
                        // Orbit v2 cutout: the line shows everywhere except in a circle round the
                        // dot (moved every frame, see the effect above)
                        <mask id={cutoutId} maskUnits="userSpaceOnUse" x={-orbitW} y={-orbitH} width={orbitW * 3} height={orbitH * 3}>
                            <rect x={-orbitW} y={-orbitH} width={orbitW * 3} height={orbitH * 3} fill="white" />
                            <circle ref={cutoutHole} r={size / 2 + v2.cutoutGap} cx={-999} cy={-999} fill="black" />
                        </mask>
                    )}
                    <ellipse
                        cx={orbitW / 2}
                        cy={orbitH / 2}
                        rx={rx}
                        ry={ry}
                        transform={`rotate(${tilt} ${orbitW / 2} ${orbitH / 2})`}
                        fill="none"
                        stroke={orbit.pathColor}
                        strokeOpacity={orbit.pathOpacity}
                        strokeWidth={orbit.pathWidth}
                        mask={cutoutOn && i === 0 ? `url(#${cutoutId})` : undefined}
                    />
                </svg>
            )}
            {Array.from({ length: orbitPer }, (_, j) => (
                // the outer span moves round the path; the inner one is the dot, and does the
                // intro and outro (grow and fade in place, without pulling the dot to the middle)
                <span
                    key={j}
                    ref={(el) => {
                        orbitDots.current[i * orbitPer + j] = el
                    }}
                    style={{
                        position: "absolute",
                        left: `calc(var(--u) * ${(orbitW - size) / 2})`,
                        top: `calc(var(--u) * ${(orbitH - size) / 2})`,
                        width: `calc(var(--u) * ${size})`,
                        height: `calc(var(--u) * ${size})`,
                        opacity: 0,
                        willChange: "transform, opacity",
                    }}
                >
                    <span
                        ref={(el) => {
                            orbitInner.current[i * orbitPer + j] = el
                        }}
                        style={{ position: "absolute", inset: 0, borderRadius: `${orbit.dotRadius}%`, background: orbit.color, willChange: "transform, opacity" }}
                    />
                </span>
            ))}
        </div>
    )

    return (
        <div className={className} role="status" aria-label={label.show && wordShown ? wordShown : "Loading"} style={{ width: "100%", display: "flex", justifyContent: "center", ...style }}>
            <div style={{ width: `${values.Scale * 100}%`, flex: "none", containerType: "inline-size" }}>
                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: `calc(var(--u) * ${label.gap})`,
                        // centreOn Animation: an empty space on the left as wide as the word side
                        paddingLeft: centreAnim ? `calc(var(--u) * ${wordRoom})` : undefined,
                        ["--u" as string]: `calc(100cqw / ${base})`,
                    }}
                >
                {/* the animation, drawn at its design size and scaled by k from its top left
                    corner, in a box of the scaled size so the word sits beside it */}
                <div style={{ position: "relative", flex: "none", width: `calc(var(--u) * ${grid * k})`, height: `calc(var(--u) * ${gridH * k})` }}>
                <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: k !== 1 ? `scale(${k})` : undefined }}>
                {isShuffle ? (
                    // Shuffle: the grid; which dots are lit is set from the effect above
                    <div key={layout.key} style={{ position: "relative", flex: "none", width: `calc(var(--u) * ${shufBox})`, height: `calc(var(--u) * ${shufBoxH})` }}>
                        {layout.spots.map((p, i) => (
                            <span
                                key={i}
                                ref={(el) => {
                                    shufDots.current[i] = el
                                }}
                                style={{
                                    position: "absolute",
                                    left: `calc(var(--u) * ${(p.x - layout.minX) * shuf.pitch})`,
                                    top: `calc(var(--u) * ${(p.y - layout.minY) * shuf.pitch})`,
                                    width: `calc(var(--u) * ${shuf.size})`,
                                    height: `calc(var(--u) * ${shuf.size})`,
                                    borderRadius: `${shuf.dotRadius}%`,
                                    background: shuf.color,
                                    opacity: shuf.off,
                                    // Smooth and Crawl: a long, soft fade, so the shapes blend into each other
                                    transition:
                                        shuf.transition === "Quick"
                                            ? `opacity ${shuf.fadeMs}ms ease-out`
                                            : `opacity ${Math.round(shuf.stepMs * shuf.blend)}ms cubic-bezier(0.45, 0, 0.55, 1)`,
                                }}
                            />
                        ))}
                    </div>
                ) : (
                    // Orbit: just the dot, in a box as big as its (invisible) ellipse
                    <div
                        ref={orbitBox}
                        style={{
                            position: "relative",
                            flex: "none",
                            width: `calc(var(--u) * ${orbitW})`,
                            height: `calc(var(--u) * ${orbitH})`,
                        }}
                    >
                        {orbit.connect && (
                            // the lines between the dots (drawn under them, updated every frame)
                            <svg
                                viewBox={`0 0 ${orbitW} ${orbitH}`}
                                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}
                                aria-hidden
                            >
                                <path
                                    ref={orbitLines}
                                    fill="none"
                                    stroke={orbit.lineColor}
                                    strokeOpacity={orbit.lineOpacity}
                                    strokeWidth={orbit.lineWidth}
                                    strokeLinejoin="round"
                                />
                            </svg>
                        )}
                        {orbitPaths.map((path, i) => orbitLayer(i, path))}
                    </div>
                )}
                </div>
                </div>
                {label.show && shown.text && (
                    <span
                        ref={word}
                        aria-hidden
                        style={{
                            flex: "none",
                            fontFamily,
                            fontWeight: label.weight,
                            fontSize: `calc(var(--u) * ${label.size})`,
                            letterSpacing: `${label.letterSpacing}em`,
                            lineHeight: 1,
                            // the shimmer paints the word only inside its box: room for
                            // descenders (g) and overhangs, taken back by the margin so
                            // nothing moves
                            padding: "0.25em 0.1em",
                            margin: "-0.25em -0.1em",
                            whiteSpace: "nowrap",
                            color: wordColor,
                            transform: `translateY(calc(var(--u) * ${label.nudgeY}))`,
                            ...(shimmering && {
                                color: "transparent",
                                backgroundImage: `linear-gradient(90deg, ${wordColor} 0%, ${wordColor} ${50 - band}%, ${sh.color} 50%, ${wordColor} ${50 + band}%, ${wordColor} 100%)`,
                                backgroundSize: "300% 100%",
                                backgroundPosition: "100% 0",
                                backgroundClip: "text",
                                WebkitBackgroundClip: "text",
                            }),
                        }}
                    >
                        {shown.text}
                    </span>
                )}
                </div>
            </div>
        </div>
    )
}

// the word's width in px at its natural size (measured once the font has loaded), so the
// loader can scale the dots and the word together to its parent's width
function useTextWidth(text: string, font: string, letterSpacingPx: number) {
    const [fontsReady, setFontsReady] = useState(false)
    useEffect(() => {
        let live = true
        document.fonts.load(font, text).then(() => live && setFontsReady(true))
        return () => {
            live = false
        }
    }, [font, text])
    if (!text || typeof document === "undefined") return 0
    const ctx = (measureCanvas ??= document.createElement("canvas")).getContext("2d")
    if (!ctx) return 0
    ctx.font = font
    void fontsReady
    return Math.ceil(ctx.measureText(text).width + letterSpacingPx * [...text].length)
}
let measureCanvas: HTMLCanvasElement | undefined

/** The loader with its own dials, replay and Copy values wired up. */
export default function WaveLoaderTuned(props: { className?: string; style?: CSSProperties }) {
    const [run, setRun] = useState(0)
    const latest = useRef<unknown>(null)
    const values = useWaveLoaderDials((action) => {
        if (action.endsWith("replay")) setRun((n) => n + 1)
        if (action.endsWith("copyValues")) void copyText(buildDefaultsSnippet("waveLoader", waveLoaderConfig, latest.current))
    })
    useEffect(() => {
        latest.current = values
    })
    // nothing until the values and the word's font are in: DialKit hands out the code defaults
    // for the first render and the saved values only after it (an old word, then a jump), and
    // the word is measured in its font (a fallback first, then a jump when Geist arrives)
    const [mounted, setMounted] = useState(false)
    const [ready, setReady] = useState(false)
    useEffect(() => setMounted(true), [])
    useEffect(() => {
        if (!mounted) return
        let live = true
        const l = values.Label
        const family = l.font === "Geist Mono" ? '"Geist Mono"' : "Geist"
        const done = () => live && setReady(true)
        // a slow or missing font still shows the loader after a moment
        const timer = window.setTimeout(done, 1500)
        document.fonts.load(`${l.weight} 16px ${family}`, l.text || "a").then(done, done)
        return () => {
            live = false
            clearTimeout(timer)
        }
    }, [mounted])
    if (!ready) return null
    return <WaveLoader values={values} run={run} {...props} />
}

function useReducedMotion() {
    const [reduced, setReduced] = useState(false)
    useEffect(() => {
        const mq = matchMedia("(prefers-reduced-motion: reduce)")
        const update = () => setReduced(mq.matches)
        update()
        mq.addEventListener("change", update)
        return () => mq.removeEventListener("change", update)
    }, [])
    return reduced
}
