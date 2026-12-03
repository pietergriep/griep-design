// DialKit doesn't remember which folders are open. This keeps them as they were across reloads:
// every toggle saves each folder's open/closed state (in this browser), and on load the
// folders are opened or closed to match. Folders are known by their path of names
// ("Loader/Orbit tech"), read from DialKit's folder headers.

const HEADER = ".dialkit-folder-header-top"

function pathOf(header: Element) {
    const names: string[] = []
    let folder = header.closest(".dialkit-folder")
    while (folder) {
        const own = folder.querySelector(`:scope > .dialkit-folder-header ${HEADER}`)
        names.unshift(own?.getAttribute("aria-label") ?? "?")
        folder = folder.parentElement?.closest(".dialkit-folder") ?? null
    }
    return names.join("/")
}

const isOpen = (header: Element) => header.getAttribute("aria-expanded") === "true"

/** Start remembering; returns a function that stops. */
export function rememberDialFolders(storageKey: string) {
    let saved: Record<string, boolean> = {}
    try {
        saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}")
    } catch {}

    const save = () => {
        for (const h of document.querySelectorAll(HEADER)) saved[pathOf(h)] = isOpen(h)
        try {
            localStorage.setItem(storageKey, JSON.stringify(saved))
        } catch {}
    }

    // put folders back as saved; folders inside closed ones only appear once opened, so this
    // runs again whenever new headers show up (each header only once)
    const done = new WeakSet<Element>()
    let applying = false
    const apply = () => {
        applying = true
        for (const h of document.querySelectorAll(HEADER)) {
            if (done.has(h)) continue
            done.add(h)
            const want = saved[pathOf(h)]
            if (want !== undefined && want !== isOpen(h)) (h as HTMLElement).click()
        }
        applying = false
    }

    const onToggle = (e: Event) => {
        if (applying) return
        const t = e.target as Element | null
        if (e instanceof KeyboardEvent && e.key !== "Enter" && e.key !== " ") return
        if (t?.closest(HEADER)) setTimeout(save, 60) // after DialKit has flipped it
    }
    const observer = new MutationObserver(apply)
    observer.observe(document.body, { childList: true, subtree: true })
    document.addEventListener("click", onToggle, true)
    document.addEventListener("keydown", onToggle, true)
    apply()

    return () => {
        observer.disconnect()
        document.removeEventListener("click", onToggle, true)
        document.removeEventListener("keydown", onToggle, true)
    }
}
