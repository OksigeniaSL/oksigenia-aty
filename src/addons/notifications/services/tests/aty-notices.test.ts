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

import { AddonNotificationsAtyNoticesProvider } from '@addons/notifications/services/aty-notices';

describe('AddonNotificationsAtyNoticesProvider.ownWords', () => {

    const notices = new AddonNotificationsAtyNoticesProvider();
    const url = 'https://school.example.org/local/oksigeniameals/sends.php';
    const subject = 'The order of the week of the 14th waits for your approval';

    it('drops the title said again and the link the button already says', () => {
        const html = `<p>${subject}</p><p>It leaves on Monday at 9:00 unless someone stops it.</p>`
            + `<p><a href="${url}">See what is held</a></p>`;

        expect(notices.ownWords(html, subject, 'See what is held', url))
            .toEqual('<p>It leaves on Monday at 9:00 unless someone stops it.</p>');
    });

    it('leaves nothing when the text only says the title and the link', () => {
        const html = `<p>${subject}.</p><p>«See what is held»</p>`;

        expect(notices.ownWords(html, subject, 'See what is held', url)).toEqual('');
    });

    it('keeps a text that says more, and a link to somewhere else', () => {
        const html = '<p>Three families answered.</p><p><a href="https://elsewhere.example.com/">The form</a></p>';

        expect(notices.ownWords(html, subject, 'See what is held', url)).toEqual(html);
    });

    it('reads plain text line by line', () => {
        expect(notices.ownWords(`${subject}\nIt leaves on Monday.`, subject, null, null)).toEqual('<p>It leaves on Monday.</p>');
    });

});
