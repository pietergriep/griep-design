import { DialRoot } from "dialkit"
import "dialkit/styles.css"
import { useEffect } from "react"
import WaveLoaderTuned from "../components/islands/WaveLoader"
import { StudioFrame } from "../components/studio/StudioFrame"
import { rememberDialFolders } from "../lib/dial-folders"

// Dev-only page (/studio/loader, see astro.config.mjs): the wave loader in the studio,
// with its own dials (Loader) and the studio's (Studio) in one panel. The panel's folders
// stay open or closed as they were when the page is reloaded.
export default function LoaderStudio() {
    useEffect(() => rememberDialFolders("dialkit-folders:studio-loader"), [])
    return (
        <>
            <StudioFrame slug="loader">
                <WaveLoaderTuned />
            </StudioFrame>
            <DialRoot position="top-right" />
        </>
    )
}
