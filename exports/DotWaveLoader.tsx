import { useEffect, useRef, useState, type CSSProperties } from "react"

/**
 * DotWaveLoader: 9 dots in a 3 x 3 grid waving like a flag, each in its own colour.
 * Standalone: needs only React. The values are the ones tuned in the griep.design loader
 * studio ("Wave big", Placenet colours, saturation 1.6), baked in as constants.
 *
 *   <DotWaveLoader />            80 px wide (the size it was tuned at)
 *   <DotWaveLoader size={32} />  any width in px; dots and gaps stay whole screen pixels
 */

// --- tuned values (px at the design size of 80 px wide) ---
const DOT = 22 // dot size
const PITCH = 29 // centre to centre
const RADIUS = 2 // corner radius
const GRID = 2 * PITCH + DOT // 80: the loader's design width (and height)

const COLORS = [
    ["#FF843E", "#7BCDFF", "#4F4DF8"], // top row: orange, sky blue, indigo
    ["#FFC732", "#FF843E", "#7BCDFF"], // yellow, orange, sky blue
    ["#B874FF", "#FFC732", "#FF843E"], // bottom row: lavender, yellow, orange
]
const SATURATION = 1.6

const DURATION = 1600 // ms, one dot's full swing up and down
const AMPLITUDE = 20 // % of a dot, how far the far (right) end moves up and down
const WAVELENGTH = 0.6 // how much of one wave fits across the loader
const ROW_SHIFT = 0.1 // each row a step behind the one above
const ANCHOR = 0.35 // how much the left side moves compared with the right
const OPACITY_HIGH = 1
const OPACITY_LOW = 0.15 // faintest at the bottom of the swing

// easeInOutSine: between the two extremes this traces a sine, the smoothest swing
const SINE = "cubic-bezier(0.37, 0, 0.63, 1)"

const DOTS = Array.from({ length: 9 }, (_, i) => ({ c: i % 3, r: Math.floor(i / 3) }))

export function DotWaveLoader({
    size = GRID,
    label = "Loading",
    className,
    style,
}: {
    /** width (and height) of the loader in px */
    size?: number
    /** what screen readers announce */
    label?: string
    className?: string
    style?: CSSProperties
}) {
    const dots = useRef<(HTMLSpanElement | null)[]>([])
    const reduced = useReducedMotion()

    // dot size and spacing rounded to whole screen pixels, so every gap is the same
    const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1
    const snap = (n: number) => Math.round(n * dpr) / dpr
    const scale = size / GRID
    const dot = Math.max(1 / dpr, snap(DOT * scale))
    const pitch = Math.max(dot, snap(PITCH * scale))
    const inset = snap((size - (2 * pitch + dot)) / 2)

    useEffect(() => {
        const anims = DOTS.flatMap(({ c, r }, i) => {
            const el = dots.current[i]
            if (!el) return []
            const phase = c / 2 // left to right
            const amp = AMPLITUDE * (ANCHOR + (1 - ANCHOR) * phase)
            const lag = (phase * WAVELENGTH + r * ROW_SHIFT) % 1
            // a negative delay starts every dot mid-swing, so it's already waving on frame one
            const timing = { duration: DURATION, delay: -(1 - lag) * DURATION, iterations: Infinity }
            const out: Animation[] = []
            // up, down, up (with reduced motion the dots stay put and only fade)
            if (!reduced)
                out.push(
                    el.animate(
                        [
                            { transform: `translateY(${-amp}%)`, easing: SINE },
                            { transform: `translateY(${amp}%)`, easing: SINE },
                            { transform: `translateY(${-amp}%)` },
                        ],
                        timing,
                    ),
                )
            // bright at the top of the swing, faint at the bottom
            out.push(
                el.animate(
                    [
                        { opacity: OPACITY_HIGH, easing: SINE },
                        { opacity: OPACITY_LOW, easing: SINE },
                        { opacity: OPACITY_HIGH },
                    ],
                    timing,
                ),
            )
            return out
        })
        return () => anims.forEach((a) => a.cancel())
    }, [reduced])

    return (
        <div
            role="status"
            aria-label={label}
            className={className}
            style={{ position: "relative", width: size, height: size, flex: "none", filter: `saturate(${SATURATION})`, ...style }}
        >
            {DOTS.map(({ c, r }, i) => (
                <span
                    key={i}
                    ref={(el) => {
                        dots.current[i] = el
                    }}
                    style={{
                        position: "absolute",
                        left: inset + c * pitch,
                        top: inset + r * pitch,
                        width: dot,
                        height: dot,
                        borderRadius: Math.min(RADIUS * scale, dot / 2),
                        background: COLORS[r][c],
                        willChange: "transform, opacity",
                    }}
                />
            ))}
        </div>
    )
}

export default DotWaveLoader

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
