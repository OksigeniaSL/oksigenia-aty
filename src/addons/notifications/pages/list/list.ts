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

import { AfterViewInit, Component, OnDestroy, viewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { CoreUtils } from '@static/utils';
import { CoreEventObserver, CoreEvents } from '@static/events';
import {
    AddonNotifications, AddonNotificationsGetReadType, AddonNotificationsNotificationMessageFormatted,
} from '../../services/notifications';
import {
    AddonNotificationsAtyGroup,
    AddonNotificationsAtyKind,
    AddonNotificationsAtyNotices,
    AddonNotificationsAtyNoticesData,
    AddonNotificationsAtyPlace,
} from '../../services/aty-notices';
import { AddonNotificationsAtyLogoComponent } from '../../components/aty-logo/aty-logo';
import { Translate } from '@singletons';
import { CoreNavigator } from '@services/navigator';
import { CoreSplitViewComponent } from '@components/split-view/split-view';
import { CoreRoutedItemsManagerSourcesTracker } from '@classes/items-management/routed-items-manager-sources-tracker';
import { CorePushNotificationsDelegate } from '@features/pushnotifications/services/push-delegate';
import { CoreSites } from '@services/sites';
import { CoreTime } from '@static/time';
import { AddonNotificationsNotificationsSource } from '@addons/notifications/classes/notifications-source';
import { CoreListItemsManager } from '@classes/items-management/list-items-manager';
import { AddonLegacyNotificationsNotificationsSource } from '@addons/notifications/classes/legacy-notifications-source';
import { CoreLocalNotifications } from '@services/local-notifications';
import { CoreConfig } from '@services/config';
import { CorePlatform } from '@services/platform';
import { CorePromiseUtils } from '@static/promise-utils';
import { CoreAlerts } from '@services/overlays/alerts';
import { CoreSharedModule } from '@/core/shared.module';
import { CoreMainMenuUserButtonComponent } from '@features/mainmenu/components/user-menu-button/user-menu-button';
import {
    ADDONS_NOTIFICATIONS_MAIN_PAGE_NAME,
    ADDONS_NOTIFICATIONS_READ_CHANGED_EVENT,
    ADDONS_NOTIFICATIONS_READ_CRON_EVENT,
} from '@addons/notifications/constants';
import { CoreConfigSettingKey } from '@/core/constants';

/**
 * Page that displays the list of notifications.
 */
@Component({
    selector: 'page-addon-notifications-list',
    templateUrl: 'list.html',
    styleUrls: ['list.scss', '../../notifications.scss'],
    imports: [
        CoreSharedModule,
        CoreMainMenuUserButtonComponent,
        AddonNotificationsAtyLogoComponent,
    ],
})
export default class AddonNotificationsListPage implements AfterViewInit, OnDestroy {

    readonly splitView = viewChild.required(CoreSplitViewComponent);
    notifications!: CoreListItemsManager<AddonNotificationsNotificationMessageFormatted, AddonNotificationsNotificationsSource>;
    fetchMoreNotificationsFailed = false;
    canMarkAllNotificationsAsRead = false;
    loadingMarkAllNotificationsAsRead = false;
    hasNotificationsPermission = true;
    permissionWarningHidden = false;
    atyNotices?: AddonNotificationsAtyNoticesData; // Oksigenia Aty: the notices in two, when the site says which ask something.

    protected atyUnread: AddonNotificationsNotificationMessageFormatted[] = [];

    protected isCurrentView?: boolean;
    protected cronObserver?: CoreEventObserver;
    protected readObserver?: CoreEventObserver;
    protected pushObserver?: Subscription;
    protected pendingRefresh = false;
    protected appResumeSubscription?: Subscription;

    constructor() {
        try {
            const source = CoreRoutedItemsManagerSourcesTracker.getOrCreateSource(
                CoreSites.getRequiredCurrentSite().isVersionGreaterEqualThan('4.0')
                    ? AddonNotificationsNotificationsSource
                    : AddonLegacyNotificationsNotificationsSource,
                [],
            );

            this.notifications = new CoreListItemsManager(source, AddonNotificationsListPage);
        } catch(error) {
            CoreAlerts.showError(error);
            CoreNavigator.back();

            return;
        }

        this.checkPermission();
        this.appResumeSubscription = CorePlatform.resume.subscribe(() => {
            this.checkPermission();
        });
    }

    /**
     * @inheritdoc
     */
    async ngAfterViewInit(): Promise<void> {
        await this.fetchInitialNotifications();

        this.notifications.start(this.splitView());

        this.cronObserver = CoreEvents.on(ADDONS_NOTIFICATIONS_READ_CRON_EVENT, () => {
            if (!this.isCurrentView) {
                return;
            }

            this.refreshNotifications();
        }, CoreSites.getCurrentSiteId());

        this.pushObserver = CorePushNotificationsDelegate.on('receive').subscribe((notification) => {
            // New notification received. If it's from current site, refresh the data.
            if (!this.isCurrentView) {
                this.pendingRefresh = true;

                return;
            }

            if (!CoreUtils.isTrueOrOne(notification.notif) || !CoreSites.isCurrentSite(notification.site)) {
                return;
            }

            this.refreshNotifications();
        });

        this.readObserver = CoreEvents.on(ADDONS_NOTIFICATIONS_READ_CHANGED_EVENT, (data) => {
            if (!data.id) {
                // Oksigenia Aty: several at once, or one back to unread: what asks something is asked again.
                this.loadAty(true);

                return;
            }

            const notification = this.notifications.items.find((notification) => notification.id === data.id);
            if (!notification) {
                return;
            }

            notification.read = true;
            notification.timeread = data.time;
            this.loadMarkAllAsReadButton();
            this.loadAty(true);
        });

        CoreSites.loginNavigationFinished();
    }

    /**
     * Check if the app has permission to display notifications.
     */
    protected async checkPermission(): Promise<void> {
        this.permissionWarningHidden = !!(await CoreConfig.get(CoreConfigSettingKey.DONT_SHOW_NOTIFICATIONS_PERMISSION_WARNING, 0));
        this.hasNotificationsPermission = await CoreLocalNotifications.hasNotificationsPermission();
    }

    /**
     * Convenience function to get notifications. Gets unread notifications first.
     *
     * @param reload Whether to reload the list or load the next page.
     */
    protected async fetchNotifications(reload: boolean): Promise<void> {
        if (reload) {
            await Promise.all([this.notifications.reload(), this.loadAty()]);
        } else {
            await this.notifications.load();
        }

        this.fetchMoreNotificationsFailed = false;
        this.loadMarkAllAsReadButton();
    }

    /**
     * Obtain the initial batch of notifications.
     */
    private async fetchInitialNotifications(): Promise<void> {
        try {
            await this.fetchNotifications(true);
        } catch (error) {
            CoreAlerts.showError(error, { default: 'Error loading notifications' });

            this.notifications.reset();
        }
    }

    /**
     * Load a new batch of Notifications.
     *
     * @param complete Completion callback.
     */
    async fetchMoreNotifications(complete: () => void): Promise<void> {
        try {
            await this.fetchNotifications(false);
        } catch (error) {
            CoreAlerts.showError(error, { default: 'Error loading more notifications' });

            this.fetchMoreNotificationsFailed = true;
        }

        complete();
    }

    /**
     * Mark all notifications as read.
     *
     * @returns Promise resolved when done.
     */
    async markAllNotificationsAsRead(): Promise<void> {
        this.loadingMarkAllNotificationsAsRead = true;

        await CorePromiseUtils.ignoreErrors(AddonNotifications.markAllNotificationsAsRead());

        CoreEvents.trigger(ADDONS_NOTIFICATIONS_READ_CHANGED_EVENT, {
            time: CoreTime.timestamp(),
        }, CoreSites.getCurrentSiteId());

        await this.refreshNotifications();
    }

    /**
     * Load mark all notifications as read button.
     *
     * @returns Promise resolved when done.
     */
    protected async loadMarkAllAsReadButton(): Promise<void> {
        // Check if mark all as read should be displayed (there are unread notifications).
        try {
            this.loadingMarkAllNotificationsAsRead = true;

            const unreadCountData = await AddonNotifications.getUnreadNotificationsCount();

            this.canMarkAllNotificationsAsRead = unreadCountData.count > 0;
        } finally {
            this.loadingMarkAllNotificationsAsRead = false;
        }
    }

    /**
     * Refresh notifications.
     *
     * @param refresher Refresher.
     */
    async refreshNotifications(refresher?: HTMLIonRefresherElement): Promise<void> {
        await CorePromiseUtils.ignoreErrors(AddonNotifications.invalidateNotificationsList());
        await CorePromiseUtils.ignoreErrors(AddonNotificationsAtyNotices.invalidate());
        await CorePromiseUtils.ignoreErrors(this.fetchNotifications(true));

        refresher?.complete();
    }

    /**
     * Oksigenia Aty: load the notices that ask something, when the site says which they are.
     *
     * @param fresh Whether to ask the site again instead of the copy kept.
     */
    protected async loadAty(fresh = false): Promise<void> {
        try {
            if (!(await AddonNotificationsAtyNotices.isAvailable())) {
                this.atyNotices = undefined;

                return;
            }
            if (fresh) {
                await CorePromiseUtils.ignoreErrors(AddonNotificationsAtyNotices.invalidate());
            }
            this.atyNotices = await AddonNotificationsAtyNotices.getNotices();
        } catch {
            // Without them and without a copy, the list as it was.
        }
    }

    /**
     * Oksigenia Aty: what is only for knowing: everything loaded but the unread that ask something, which go above.
     *
     * @returns The notices.
     */
    get forKnowing(): AddonNotificationsNotificationMessageFormatted[] {
        return this.notifications.items.filter((notification) => !(this.kindOf(notification)?.asks && !notification.timeread));
    }

    /**
     * Oksigenia Aty: the kind of a notice, as the site says it.
     *
     * @param notification The notice.
     * @returns Its kind.
     */
    kindOf(notification: AddonNotificationsNotificationMessageFormatted): AddonNotificationsAtyKind | undefined {
        return AddonNotificationsAtyNotices.kindOf(this.atyNotices, notification);
    }

    /**
     * Oksigenia Aty: when, as a person says it.
     *
     * @param timestamp Seconds.
     * @returns The words.
     */
    when(timestamp: number): string {
        return AddonNotificationsAtyNotices.when(timestamp);
    }

    /**
     * Oksigenia Aty: when, short, for the side of a line.
     *
     * @param timestamp Seconds.
     * @returns The words.
     */
    whenShort(timestamp: number): string {
        return AddonNotificationsAtyNotices.whenShort(timestamp);
    }

    /**
     * Oksigenia Aty: what the button of a place says: the words of its link, as its plugin says where it leads.
     *
     * @param place The place.
     * @returns The words.
     */
    placeLabel(place: AddonNotificationsAtyPlace): string {
        return place.label || Translate.instant('addon.notifications.atyopen');
    }

    /**
     * Oksigenia Aty: go where some notices are done; they are read then.
     *
     * @param place The place.
     */
    async goTo(place: AddonNotificationsAtyPlace): Promise<void> {
        if (!place.url) {
            const group = this.atyNotices?.groups.find((group) => group.places.includes(place));
            if (group) {
                await this.openGroupNotice(group);
            }

            return;
        }
        const now = CoreTime.timestamp();
        this.notifications.items.filter((notification) => place.ids.includes(notification.id)).forEach((notification) => {
            notification.read = true;
            notification.timeread = now;
        });
        if (this.atyNotices) {
            this.atyNotices.groups = this.atyNotices.groups
                .map((group) => ({ ...group, places: group.places.filter((other) => other.url !== place.url) }))
                .filter((group) => group.places.length > 0 || !group.ids.some((id) => place.ids.includes(id)));
        }
        CorePromiseUtils.ignoreErrors(AddonNotificationsAtyNotices.markRead(place.ids).then(() => this.loadAty(true)));
        await AddonNotificationsAtyNotices.openPlace(place.url);
    }

    /**
     * Oksigenia Aty: open the newest notice of a group, to read it whole.
     *
     * @param group The group.
     */
    async openGroupNotice(group: AddonNotificationsAtyGroup): Promise<void> {
        const id = group.ids[0];
        const loaded = this.notifications.items.find((notification) => notification.id === id);
        if (loaded) {
            await this.notifications.select(loaded);

            return;
        }
        let notification = this.atyUnread.find((unread) => unread.id === id);
        if (!notification) {
            this.atyUnread = await CorePromiseUtils.ignoreErrors(
                AddonNotifications.getNotificationsWithStatus(AddonNotificationsGetReadType.UNREAD, { limit: 50 }),
                [],
            );
            notification = this.atyUnread.find((unread) => unread.id === id);
        }
        if (notification) {
            await CoreNavigator.navigateToSitePath(`${ADDONS_NOTIFICATIONS_MAIN_PAGE_NAME}/notification`, {
                params: { notification },
            });

            return;
        }
        if (group.places[0]?.url) {
            await this.goTo(group.places[0]);
        }
    }

    /**
     * Open notification settings.
     */
    openSettings(): void {
        CoreLocalNotifications.openNotificationSettings();
    }

    /**
     * Hide permission warning.
     */
    hidePermissionWarning(): void {
        CoreConfig.set(CoreConfigSettingKey.DONT_SHOW_NOTIFICATIONS_PERMISSION_WARNING, 1);
        this.permissionWarningHidden = true;
    }

    /**
     * User entered the page.
     */
    ionViewDidEnter(): void {
        this.isCurrentView = true;

        if (!this.pendingRefresh) {
            return;
        }

        this.pendingRefresh = false;

        this.refreshNotifications();
    }

    /**
     * User left the page.
     */
    ionViewDidLeave(): void {
        this.isCurrentView = false;
    }

    /**
     * @inheritdoc
     */
    ngOnDestroy(): void {
        this.cronObserver?.off();
        this.readObserver?.off();
        this.pushObserver?.unsubscribe();
        this.notifications?.destroy();
        this.appResumeSubscription?.unsubscribe();
    }

}
