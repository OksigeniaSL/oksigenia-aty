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

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CoreSharedModule } from '@/core/shared.module';

/**
 * Oksigenia Aty: the mark of a notice, on its light tile: the logo of the plugin that sends it, the app's own icon of an
 * activity, or a drawing of what Moodle's own notices are about (a key for the account, a book for the courses).
 */
@Component({
    selector: 'addon-notifications-aty-logo',
    templateUrl: 'aty-logo.html',
    styleUrl: 'aty-logo.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CoreSharedModule],
})
export class AddonNotificationsAtyLogoComponent {

    readonly logo = input<string | undefined>('');
    readonly component = input<string | undefined>('');
    readonly eventtype = input<string | undefined>('');

    readonly modname = computed(() => {
        const component = this.component() ?? '';

        return !this.logo() && component.startsWith('mod_') ? component.substring(4) : '';
    });

    readonly icon = computed(() => {
        switch (this.eventtype()) {
            case 'newlogin':
                return 'fas-key';
            case 'coursecontentupdated':
            case 'coursecompleted':
            case 'enrolcoursewelcomemessage':
            case 'courserequested':
            case 'courserequestapproved':
            case 'courserequestrejected':
                return 'fas-book-open';
            case 'badgerecipientnotice':
            case 'badgecreatornotice':
                return 'fas-award';
            case 'messagecontactrequests':
                return 'fas-comment';
            default:
                return 'fas-bell';
        }
    });

}
