// "Copy values" for DialKit panels: the current values as a config in the same shape as the
// defaults, so tuned numbers can be pasted back into the source.
type Json = string | number | boolean | null | Json[] | { [k: string]: Json }

function isTuple(v: unknown): v is number[] {
    return Array.isArray(v) && v.length >= 3 && v.every((n) => typeof n === "number")
}

const round = (n: number) => Math.round(n * 1000) / 1000

function merge(config: unknown, value: unknown): Json {
    if (isTuple(config)) {
        const [, ...rest] = config
        return [typeof value === "number" ? round(value) : config[0], ...rest]
    }
    if (config && typeof config === "object" && !Array.isArray(config)) {
        const c = config as Record<string, unknown>
        if (c.type === "action") return c as Json
        if (c.type === "spring" || c.type === "easing") {
            const v = (value ?? {}) as Record<string, unknown>
            const out: Record<string, Json> = {}
            for (const k of Object.keys(c)) out[k] = (k in v ? v[k] : c[k]) as Json
            return out
        }
        if (c.type === "select" || c.type === "color" || c.type === "image" || c.type === "text")
            // an uploaded image is a data URL, megabytes long: leave it out of the copied values
            return { ...(c as Record<string, Json>), default: (typeof value === "string" && value.startsWith("data:") ? c.default : (value ?? c.default)) as Json }
        const out: Record<string, Json> = {}
        const v = (value ?? {}) as Record<string, unknown>
        for (const k of Object.keys(c)) out[k] = k.startsWith("_") ? (c[k] as Json) : merge(c[k], v[k])
        return out
    }
    return (value ?? config) as Json
}

export function buildDefaultsSnippet(name: string, config: unknown, values: unknown) {
    const body = JSON.stringify(merge(config, values), null, 4).replace(/"([A-Za-z_$][\w$]*)":/g, "$1:")
    return `// ${name} — tuned values\nexport const ${name}Config = ${body}\n`
}

export async function copyText(text: string) {
    try {
        await navigator.clipboard.writeText(text)
    } catch {
        const ta = document.createElement("textarea")
        ta.value = text
        document.body.appendChild(ta)
        ta.select()
        document.execCommand("copy")
        ta.remove()
    }
}
