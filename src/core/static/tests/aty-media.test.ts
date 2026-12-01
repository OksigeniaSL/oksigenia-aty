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
import { atyDropSiteSrcsets, atyMediaNeedsJsPlayer } from '@static/aty-media';

describe('atyMediaNeedsJsPlayer', () => {

    const isWebm = (source: string): boolean => source.endsWith('.webm');

    it('plays natively when one source does', () => {
        expect(atyMediaNeedsJsPlayer(['islas.mp4', 'islas.webm'], isWebm)).toBe(false);
        expect(atyMediaNeedsJsPlayer(['islas.webm', 'islas.mp4'], isWebm)).toBe(false);
        expect(atyMediaNeedsJsPlayer(['islas.mp4'], isWebm)).toBe(false);
    });

    it('uses the JavaScript player when no source plays natively', () => {
        expect(atyMediaNeedsJsPlayer(['islas.webm'], isWebm)).toBe(true);
        expect(atyMediaNeedsJsPlayer(['a.webm', 'b.webm'], isWebm)).toBe(true);
    });

    it('does not use it with no sources', () => {
        expect(atyMediaNeedsJsPlayer([], isWebm)).toBe(false);
    });

});

describe('atyDropSiteSrcsets', () => {

    const site = 'https://school.example.org/';
    const isSiteUrl = (url: string): boolean => url.startsWith(site);
    const file = (name: string): string => `${site}webservice/pluginfile.php/1/mod_label/intro/${name}`;

    const render = (html: string): HTMLElement => {
        const root = document.createElement('div');
        root.innerHTML = html;
        atyDropSiteSrcsets(root, isSiteUrl);

        return root;
    };

    it('keeps the src of a picture and drops its sources of the site', () => {
        const root = render(`<picture>
            <source media="(max-width:600px)" srcset="${file('tall-1080.webp')} 1080w, ${file('tall-540.webp')} 540w">
            <img src="${file('wide-960.webp')}" srcset="${file('wide-1920.webp')} 1920w, ${file('wide-960.webp')} 960w"
                sizes="100vw" alt="An island">
        </picture>`);

        expect(root.querySelectorAll('source').length).toBe(0);
        const img = root.querySelector('img');
        expect(img?.getAttribute('src')).toEqual(file('wide-960.webp'));
        expect(img?.hasAttribute('srcset')).toBe(false);
        expect(img?.hasAttribute('sizes')).toBe(false);
        expect(img?.getAttribute('alt')).toEqual('An island');
    });

    it('leaves a srcset of another site, which loads without the key', () => {
        const root = render('<img src="https://cdn.example.com/a.png" srcset="https://cdn.example.com/a@2x.png 2x">');

        expect(root.querySelector('img')?.getAttribute('srcset')).toEqual('https://cdn.example.com/a@2x.png 2x');
    });

    it('leaves a srcset with no src to fall back on', () => {
        const root = render(`<picture><source srcset="${file('a.webp')}"><img srcset="${file('a.webp')}"></picture>`);

        expect(root.querySelectorAll('source').length).toBe(1);
        expect(root.querySelector('img')?.getAttribute('srcset')).toEqual(file('a.webp'));
    });

    it('does not touch the sources of a video', () => {
        const root = render(`<video><source src="${file('a.mp4')}" type="video/mp4"></video>`);

        expect(root.querySelectorAll('video source').length).toBe(1);
    });

});
