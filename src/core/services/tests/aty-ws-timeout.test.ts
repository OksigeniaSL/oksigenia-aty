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
import { mockSingleton } from '@/testing/utils';
import { CoreNetwork } from '@services/network';
import { CoreWSProvider } from '@services/ws';

describe('CoreWSProvider request timeout (Oksigenia Aty)', () => {

    it('gives a slow mobile connection two minutes for a call', () => {
        mockSingleton(CoreNetwork, { isCellular: () => true });

        expect(new CoreWSProvider().getRequestTimeout()).toBe(120000);
    });

    it('gives WiFi, or a phone behind a VPN, one minute', () => {
        mockSingleton(CoreNetwork, { isCellular: () => false });

        expect(new CoreWSProvider().getRequestTimeout()).toBe(60000);
    });

});
