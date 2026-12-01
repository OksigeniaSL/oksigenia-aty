// (C) Copyright 2015 Moodle Pty Ltd.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/**
 * Whether a video or an audio needs the JavaScript player: only when none of its sources plays in the phone as it is.
 * A course often gives a webm next to an mp4, and the mp4 plays natively; sending the whole media to the JavaScript
 * player because of the webm left the video as an empty box, with no poster and no controls.
 *
 * @param sources The media's sources.
 * @param needsConversion Whether one source only plays through the JavaScript player.
 * @returns Whether to use the JavaScript player.
 */
export function atyMediaNeedsJsPlayer<T>(sources: T[], needsConversion: (source: T) => boolean): boolean {
    return sources.length > 0 && sources.every((source) => needsConversion(source));
}

/**
 * The app gives its key, and its copy for offline use, to the src of an image only. A srcset of the site's files, on the
 * image or on the sources of a picture, makes the web view pick one of those files without the key, and the image
 * shows broken. Where the image has a src to fall back on, that srcset goes, so the src is used.
 *
 * @param root The content.
 * @param isSiteUrl Whether an address is one of the site's.
 */
export function atyDropSiteSrcsets(root: HTMLElement, isSiteUrl: (url: string) => boolean): void {
    const hasSiteUrl = (srcset: string | null): boolean => !!srcset && srcset.split(',').some((candidate) => {
        const url = candidate.trim().split(/\s+/)[0];

        return !!url && isSiteUrl(url);
    });

    Array.from(root.querySelectorAll('picture > source[srcset]')).forEach((source) => {
        const img = source.parentElement?.querySelector('img');
        if (img?.getAttribute('src') && hasSiteUrl(source.getAttribute('srcset'))) {
            source.remove();
        }
    });

    Array.from(root.querySelectorAll('img[srcset]')).forEach((img) => {
        if (img.getAttribute('src') && hasSiteUrl(img.getAttribute('srcset'))) {
            img.removeAttribute('srcset');
            img.removeAttribute('sizes');
        }
    });
}
