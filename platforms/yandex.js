/* global YaGames */

(function () {
    'use strict';

    let ysdk;

    window.fifteenPlatform = {
        async initialize() {
            ysdk = await YaGames.init();

            return {
                language: ysdk.environment.i18n.lang,
            };
        },

        gameReady() {
            ysdk.features.LoadingAPI?.ready();
        },
    };
})();
