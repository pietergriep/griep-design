import { useDialKitController, type DialConfig } from "dialkit"
import { toPng } from "html-to-image"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { buildDefaultsSnippet, copyText } from "../../lib/dial-copy"
import defaultBackdrop from "../../dev/assets/studio-backdrop.jpg"

// Dev-only studio around one portfolio component: a backdrop (colour, or an image uploaded in
// the panel or dropped on the page), an aspect ratio, the component's scale and offset, and
// PNG export at 1x to 4x. All controls are in the DialKit panel under "Studio".

const RATIOS = ["1:1", "4:5", "3:4", "4:3", "3:2", "16:9", "9:16", "21:9", "Custom"] as const

const studioConfig = {
    Frame: {
        ratio: { type: "select", options: [...RATIOS], default: "Custom" },
        customW: [910, 100, 4000, 1],
        customH: [706, 100, 4000, 1],
    },
    Backdrop: {
        mode: { type: "select", options: ["Color", "Image"], default: "Image" },
        color: { type: "color", default: "#FFFFFF" },
        image: { type: "image" },
        fit: { type: "select", options: ["cover", "contain"], default: "cover" },
        dim: [0, 0, 1, 0.01],
        blur: [8, 0, 40, 1],
    },
    Component: {
        scale: [1, 0.02, 1, 0.01], // width as part of the frame's
        offsetX: [0, -50, 50, 0.5], // % of the frame
        offsetY: [0, -50, 50, 0.5],
    },
    Export: {
        transparent: true,
        x1: { type: "action", label: "Export 1x" },
        x2: { type: "action", label: "Export 2x" },
        x3: { type: "action", label: "Export 3x" },
        x4: { type: "action", label: "Export 4x" },
        copyValues: { type: "action", label: "Copy studio values" },
    },
} satisfies DialConfig

export function StudioFrame({ slug, children }: { slug: string; children: ReactNode }) {
    const frame = useRef<HTMLDivElement>(null)
    const latest = useRef<unknown>(null)
    const [dropped, setDropped] = useState<string | null>(null)
    const [exporting, setExporting] = useState(false)
    const dials = useDialKitController("Studio", studioConfig, {
        id: `studio-${slug}`,
        persist: true,
        onAction: (action) => {
            const n = /x([1-4])$/.exec(action)
            if (n) void exportPng(Number(n[1]))
            if (action.endsWith("copyValues")) void copyText(buildDefaultsSnippet("studio", studioConfig, latest.current))
        },
    })
    const v = dials.values
    useEffect(() => {
        latest.current = v
    })

    // a dropped image wins until another is picked in the panel; its object URL is freed on change
    useEffect(() => setDropped(null), [v.Backdrop.image])
    // an image (picked in the panel, dropped, or saved from before) switches the backdrop to
    // it straight away; clear the image to go back to the plain colour
    useEffect(() => {
        if ((v.Backdrop.image || dropped) && v.Backdrop.mode !== "Image") dials.setValue("Backdrop.mode", "Image")
    }, [v.Backdrop.image, dropped])
    useEffect(() => () => void (dropped && URL.revokeObjectURL(dropped)), [dropped])

    const [rw, rh] = v.Frame.ratio === "Custom" ? [v.Frame.customW, v.Frame.customH] : v.Frame.ratio.split(":").map(Number)
    const ratioLabel = v.Frame.ratio === "Custom" ? `${rw}x${rh}` : v.Frame.ratio.replace(":", "x")
    // the standard backdrop is a file (src/dev/assets), not a value in the panel: an image in the
    // panel is a data URL that makes pasted DialKit values megabytes long
    const image = dropped ?? (v.Backdrop.image || defaultBackdrop.src)
    const showImage = v.Backdrop.mode === "Image" && !!image
    const transparentNow = exporting && v.Export.transparent

    async function exportPng(pixelRatio: number) {
        if (!frame.current) return
        await document.fonts.ready
        setExporting(true)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        try {
            const url = await toPng(frame.current, { pixelRatio, cacheBust: true })
            const a = document.createElement("a")
            a.href = url
            a.download = `${slug}-${ratioLabel}-${pixelRatio}x.png`
            a.click()
        } finally {
            setExporting(false)
        }
    }

    return (
        <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault()
                const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"))
                if (file) setDropped(URL.createObjectURL(file))
            }}
            // the frame sits in the middle of the screen: the same room on the left as the
            // panel takes on the right
            style={{ position: "fixed", inset: 0, padding: "56px 352px", background: "#E4E4E4" }}
        >
            <div style={{ width: "100%", height: "100%", containerType: "size", display: "grid", placeItems: "center" }}>
                <div
                    ref={frame}
                    style={{
                        position: "relative",
                        overflow: "hidden",
                        width: `min(100cqw, calc(100cqh * ${rw / rh}))`,
                        aspectRatio: `${rw} / ${rh}`,
                        background: transparentNow ? "transparent" : v.Backdrop.color,
                    }}
                >
                    {showImage && !transparentNow && (
                        <>
                            <img
                                src={image}
                                crossOrigin="anonymous"
                                alt=""
                                style={{
                                    position: "absolute",
                                    inset: v.Backdrop.blur ? -v.Backdrop.blur * 2 : 0,
                                    width: `calc(100% + ${v.Backdrop.blur * 4}px)`,
                                    height: `calc(100% + ${v.Backdrop.blur * 4}px)`,
                                    objectFit: v.Backdrop.fit as "cover" | "contain",
                                    filter: v.Backdrop.blur ? `blur(${v.Backdrop.blur}px)` : undefined,
                                }}
                            />
                            <div style={{ position: "absolute", inset: 0, background: "#000", opacity: v.Backdrop.dim }} />
                        </>
                    )}
                    <div
                        style={{
                            position: "absolute",
                            left: `${50 + v.Component.offsetX}%`,
                            top: `${50 + v.Component.offsetY}%`,
                            width: `${v.Component.scale * 100}%`,
                            transform: "translate(-50%, -50%)",
                        }}
                    >
                        {children}
                    </div>
                </div>
            </div>
        </div>
    )
}
