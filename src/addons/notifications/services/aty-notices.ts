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

import { Injectable } from '@angular/core';
import { CoreSites, CoreSitesCommonWSOptions } from '@services/sites';
import { CoreSiteWSPreSets } from '@classes/sites/authenticated-site';
import { CoreCacheUpdateFrequency } from '@/core/constants';
import { CoreLang } from '@services/lang';
import { CoreContentLinksHelper } from '@features/contentlinks/services/contentlinks-helper';
import { CoreEvents } from '@static/events';
import { CoreTime } from '@static/time';
import { Translate, makeSingleton } from '@singletons';
import { AddonNotifications, AddonNotificationsNotificationMessageFormatted } from './notifications';
import { ADDONS_NOTIFICATIONS_READ_CHANGED_EVENT } from '../constants';

/**
 * Oksigenia Aty: the notices in two, what asks something of the person and what is only for knowing, as the site says
 * it (local_oksigeniaaty 0.6.14). On a site without it, the app's list stays as it was.
 */
@Injectable({ providedIn: 'root' })
export class AddonNotificationsAtyNoticesProvider {

    protected static readonly ROOT_CACHE_KEY = 'mmaNotifications:aty:';
    protected static readonly WS = 'local_oksigeniaaty_get_notices';

    /**
     * Whether the site says which notices ask something.
     *
     * @param siteId Site ID, the current one if not set.
     * @returns Whether it does.
     */
    async isAvailable(siteId?: string): Promise<boolean> {
        const site = await CoreSites.getSite(siteId);

        return site.wsAvailable(AddonNotificationsAtyNoticesProvider.WS);
    }

    /**
     * The notices that ask something, by kind, and every kind the person has.
     *
     * @param options Options.
     * @returns The notices.
     */
    async getNotices(options: CoreSitesCommonWSOptions = {}): Promise<AddonNotificationsAtyNoticesData> {
        const site = await CoreSites.getSite(options.siteId);
        const preSets: CoreSiteWSPreSets = {
            cacheKey: AddonNotificationsAtyNoticesProvider.ROOT_CACHE_KEY + 'notices',
            updateFrequency: CoreCacheUpdateFrequency.OFTEN,
            ...CoreSites.getReadingStrategyPreSets(options.readingStrategy),
        };
        const result = await site.read<AddonNotificationsAtyGetNoticesWSResponse>(
            AddonNotificationsAtyNoticesProvider.WS,
            { countonly: false },
            preSets,
        );
        const kinds: Record<string, AddonNotificationsAtyKind> = {};
        result.kinds.forEach((kind) => {
            kinds[kind.component + '/' + kind.eventtype] = kind;
        });

        return { count: result.count, groups: result.groups, kinds };
    }

    /**
     * How many unread notices ask something: the bell.
     *
     * @param siteId Site ID, the current one if not set.
     * @returns How many.
     */
    async getCount(siteId?: string): Promise<number> {
        const site = await CoreSites.getSite(siteId);
        const result = await site.read<AddonNotificationsAtyGetNoticesWSResponse>(
            AddonNotificationsAtyNoticesProvider.WS,
            { countonly: true },
            {
                cacheKey: AddonNotificationsAtyNoticesProvider.ROOT_CACHE_KEY + 'count',
                getFromCache: false, // Always the latest number, the copy only without connection.
            },
        );

        return result.count;
    }

    /**
     * Forget the notices kept, so that the next read asks the site.
     *
     * @param siteId Site ID, the current one if not set.
     */
    async invalidate(siteId?: string): Promise<void> {
        const site = await CoreSites.getSite(siteId);

        await site.invalidateWsCacheForKey(AddonNotificationsAtyNoticesProvider.ROOT_CACHE_KEY + 'notices');
    }

    /**
     * Mark several notices as read: those of a place, once the person goes there.
     *
     * @param ids The notices.
     * @param siteId Site ID, the current one if not set.
     */
    async markRead(ids: number[], siteId?: string): Promise<void> {
        siteId = siteId ?? CoreSites.getCurrentSiteId();
        await Promise.all(ids.map((id) => AddonNotifications.markNotificationRead(id, siteId).catch(() => {
            // One that fails stays unread: the person sees it again.
        })));
        await this.invalidate(siteId);
        CoreEvents.trigger(ADDONS_NOTIFICATIONS_READ_CHANGED_EVENT, { time: CoreTime.timestamp() }, siteId);
    }

    /**
     * Go where a notice is done: a screen of the app when there is one, the site's page inside the app with the session
     * started, and only an address outside the site in the phone's browser.
     *
     * @param url The address.
     * @param siteId Site ID, the current one if not set.
     */
    async openPlace(url: string, siteId?: string): Promise<void> {
        const site = await CoreSites.getSite(siteId);
        const treated = await CoreContentLinksHelper.handleLink(url, { checkRoot: false });
        if (treated) {
            return;
        }
        if (site.containsUrl(url)) {
            await site.openInAppWithAutoLogin(url);

            return;
        }
        await site.openInBrowserWithAutoLogin(url);
    }

    /**
     * A notice back to unread, to keep it for later.
     *
     * @param id The notice.
     * @param siteId Site ID, the current one if not set.
     * @returns Whether it is unread now.
     */
    async markUnread(id: number, siteId?: string): Promise<boolean> {
        const site = await CoreSites.getSite(siteId);
        const result = await site.write<{ done: boolean }>('local_oksigeniaaty_mark_notice_unread', { notificationid: id });
        await AddonNotifications.invalidateNotificationsList(site.getId());
        await this.invalidate(site.getId());
        CoreEvents.trigger(ADDONS_NOTIFICATIONS_READ_CHANGED_EVENT, { time: CoreTime.timestamp() }, site.getId());

        return result.done;
    }

    /**
     * The kind of a notice, as the site says it.
     *
     * @param notices The site's notices.
     * @param notification The notice.
     * @returns Its kind, if the site knows it.
     */
    kindOf(
        notices: AddonNotificationsAtyNoticesData | undefined,
        notification: AddonNotificationsNotificationMessageFormatted,
    ): AddonNotificationsAtyKind | undefined {
        const component = notification.component ?? notification.moodlecomponent ?? '';

        return notices?.kinds[component + '/' + (notification.eventtype ?? '')];
    }

    /**
     * When, as a person says it: «today, 8:40», «yesterday, 17:02», «Thursday, 9:14», «26 November, 8:00».
     *
     * @param timestamp Seconds.
     * @returns The words.
     */
    when(timestamp: number): string {
        const date = new Date(timestamp * 1000);
        const lang = this.lang();
        const time = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(date);
        const days = this.daysAgo(date);
        if (days === 0) {
            return Translate.instant('addon.notifications.atytoday', { $a: time });
        }
        if (days === 1) {
            return Translate.instant('addon.notifications.atyyesterday', { $a: time });
        }
        const day = days > 1 && days < 7
            ? new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(date)
            : new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(date);

        return `${day}, ${time}`;
    }

    /**
     * When, short, for the side of a line: «7:58», «Yesterday», «Thursday», «26 Nov».
     *
     * @param timestamp Seconds.
     * @returns The words.
     */
    whenShort(timestamp: number): string {
        const date = new Date(timestamp * 1000);
        const lang = this.lang();
        const days = this.daysAgo(date);
        if (days === 0) {
            return new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(date);
        }
        if (days === 1) {
            return Translate.instant('addon.notifications.atyyesterdayshort');
        }
        const day = days > 1 && days < 7
            ? new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(date)
            : new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(date);

        return day.charAt(0).toUpperCase() + day.slice(1);
    }

    /**
     * The words of a notice that add something to its title: without the title said again at the start, nor the words
     * of its link at the end, which the button already says.
     *
     * @param html The notice's text.
     * @param subject Its title.
     * @param linkName The words of its link.
     * @param linkUrl Its link.
     * @returns The text, or empty when nothing is left.
     */
    ownWords(html: string, subject: string, linkName?: string | null, linkUrl?: string | null): string {
        const box = document.createElement('div');
        box.innerHTML = html;
        if (!box.children.length) {
            // Plain text: a paragraph for each line, so that a line can go as a paragraph does.
            const lines = (box.textContent ?? '').split(/\n+/);
            box.textContent = '';
            lines.forEach((line) => {
                const paragraph = document.createElement('p');
                paragraph.textContent = line;
                box.appendChild(paragraph);
            });
        }
        const plain = (text?: string | null): string => (text ?? '').replace(/[\s.:!¡?¿«»"'“”]+/g, ' ').trim().toLowerCase();
        const blocks = (): Element[] => Array.from(box.children).filter((child) => plain(child.textContent) !== '');

        // The title said again, as the first paragraph.
        const first = blocks()[0];
        if (first && plain(subject) !== '' && plain(first.textContent) === plain(subject)) {
            first.remove();
        }

        // The link, at the end: its words, or a paragraph that is only the link.
        const last = blocks().pop();
        if (last) {
            const links = Array.from(last.querySelectorAll('a'));
            const onlyLink = links.length === 1 && plain(links[0].textContent) === plain(last.textContent);
            const sameWords = !!linkName && plain(last.textContent).includes(plain(linkName));
            const sameUrl = !!linkUrl && links.some((link) => link.getAttribute('href') === linkUrl);
            if ((onlyLink && (sameUrl || sameWords)) || (sameWords && plain(last.textContent) === plain(linkName))) {
                last.remove();
            }
        }

        return plain(box.textContent) === '' ? '' : box.innerHTML.trim();
    }

    /**
     * The app's language, for dates.
     *
     * @returns The language.
     */
    protected lang(): string {
        return CoreLang.getCurrentLanguageSync() ?? 'en';
    }

    /**
     * How many days ago a moment was, by the calendar of the phone.
     *
     * @param date The moment.
     * @returns 0 today, 1 yesterday…
     */
    protected daysAgo(date: Date): number {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const day = new Date(date);
        day.setHours(0, 0, 0, 0);

        return Math.round((today.getTime() - day.getTime()) / 86400000);
    }

}

export const AddonNotificationsAtyNotices = makeSingleton(AddonNotificationsAtyNoticesProvider);

/**
 * A notice of a group.
 */
export type AddonNotificationsAtyNotice = {
    id: number;
    subject: string;
    timecreated: number;
};

/**
 * A place where some notices of a group are done.
 */
export type AddonNotificationsAtyPlace = {
    url: string;
    label: string;
    subject: string;
    timecreated: number;
    ids: number[];
};

/**
 * The unread notices of a kind that asks something.
 */
export type AddonNotificationsAtyGroup = {
    component: string;
    eventtype: string;
    service: string;
    logo: string;
    headline: string;
    count: number;
    timecreated: number;
    ids: number[];
    places: AddonNotificationsAtyPlace[];
    notices: AddonNotificationsAtyNotice[];
};

/**
 * A kind of notice, as the site says it.
 */
export type AddonNotificationsAtyKind = {
    component: string;
    eventtype: string;
    asks: boolean;
    service: string;
    logo: string;
};

/**
 * Result of local_oksigeniaaty_get_notices.
 */
type AddonNotificationsAtyGetNoticesWSResponse = {
    count: number;
    groups: AddonNotificationsAtyGroup[];
    kinds: AddonNotificationsAtyKind[];
};

/**
 * The notices as the app uses them, the kinds by «component/eventtype».
 */
export type AddonNotificationsAtyNoticesData = {
    count: number;
    groups: AddonNotificationsAtyGroup[];
    kinds: Record<string, AddonNotificationsAtyKind>;
};
