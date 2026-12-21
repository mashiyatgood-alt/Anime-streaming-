/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-8d0d8005'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "ff8e2bb2f909735649dd7ae564192635"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3dfe61dd18b902b4302a20b69bad1e93"
  }, {
    "url": "pwa-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "index.html",
    "revision": "87d618bdad6105a8bb5789998beeaa50"
  }, {
    "url": "icon.svg",
    "revision": "f3d5b522aa1a0877a1d6e0cecbe82b25"
  }, {
    "url": "favicon.ico",
    "revision": "fcf28257c438f96e88ae15fa820958da"
  }, {
    "url": "favicon-32x32.png",
    "revision": "9d8941651bd907d42fc25396a2ac9056"
  }, {
    "url": "favicon-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "81a2ea3bbd0439056483359d7250d9c3"
  }, {
    "url": "src/assets/soraka-brand-logo.png",
    "revision": "d5f8ce1fea9e11747da40f1b30836ec6"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/vendor-react-r35SDNOY.js",
    "revision": null
  }, {
    "url": "assets/vendor-motion-oeHpbb1v.js",
    "revision": null
  }, {
    "url": "assets/vendor-icons-qWXgg7sS.js",
    "revision": null
  }, {
    "url": "assets/vendor-hls-3iQDLIyC.js",
    "revision": null
  }, {
    "url": "assets/vendor-firebase-db-BM7XEzoe.js",
    "revision": null
  }, {
    "url": "assets/vendor-firebase-auth-xvwNGgeu.js",
    "revision": null
  }, {
    "url": "assets/soraka-brand-logo-DVU1k8Fz.png",
    "revision": null
  }, {
    "url": "assets/rolldown-runtime-DoHqwKmD.js",
    "revision": null
  }, {
    "url": "assets/index-DskrNBN8.css",
    "revision": null
  }, {
    "url": "assets/index-BNnTmuM5.js",
    "revision": null
  }, {
    "url": "assets/episodeHelpers-D0ppIENn.js",
    "revision": null
  }, {
    "url": "assets/VideoPlayerModal-BuWhNgwZ.js",
    "revision": null
  }, {
    "url": "assets/SmartDropdown-x3MOpPxz.js",
    "revision": null
  }, {
    "url": "assets/SearchExploreView-DOpoFiKI.js",
    "revision": null
  }, {
    "url": "assets/ReleaseScheduleView-nx9R8vUy.js",
    "revision": null
  }, {
    "url": "assets/MediaDetailView-CbqFfwnH.js",
    "revision": null
  }, {
    "url": "assets/MatureHubView-BQXv_imK.js",
    "revision": null
  }, {
    "url": "assets/MangaReaderModal-BaHLcy6g.js",
    "revision": null
  }, {
    "url": "assets/MangaHomeView-Dy-i-irw.js",
    "revision": null
  }, {
    "url": "assets/LibraryProfileView-DmBHfIBf.js",
    "revision": null
  }, {
    "url": "assets/InfiniteAnimeMediaPicker-DpG88o_6.js",
    "revision": null
  }, {
    "url": "assets/CustomizationStudioModal-cruWvg2R.js",
    "revision": null
  }, {
    "url": "assets/CastReceiverView-BpKhj-sU.js",
    "revision": null
  }, {
    "url": "assets/AnimeIntelligenceHub-D4KTS2--.js",
    "revision": null
  }, {
    "url": "assets/AdminDashboardView-wUtNIo_6.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "81a2ea3bbd0439056483359d7250d9c3"
  }, {
    "url": "favicon-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "favicon-32x32.png",
    "revision": "9d8941651bd907d42fc25396a2ac9056"
  }, {
    "url": "favicon.ico",
    "revision": "fcf28257c438f96e88ae15fa820958da"
  }, {
    "url": "pwa-192x192.png",
    "revision": "bd739ca47058ea3f2f8a8b966a4da9f6"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3dfe61dd18b902b4302a20b69bad1e93"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "ff8e2bb2f909735649dd7ae564192635"
  }, {
    "url": "assets/aistudio/file_00000000687082089bf9940954b8abef_6879c6e9.png",
    "revision": "59a544431a902e882155b8ef5914f9fc"
  }, {
    "url": "assets/aistudio/file_000000007f508208967038ed10d1d6d7_b7bb98b5.png",
    "revision": "08002c24211f31b1a796e3c99aa01185"
  }, {
    "url": "assets/aistudio/file_00000000bf4482088128e176b3d45a7b_ab5159db.png",
    "revision": "6ab3d0fce92c870f0597915698ba48cc"
  }, {
    "url": "manifest.webmanifest",
    "revision": "328fbd47455a1c24dd5b390b93ebdf10"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^\/api\/(home-feed|manga-feed|schedule|mature-hub|infinite-feed)/i, new workbox.NetworkFirst({
    "cacheName": "soraka-feeds-cache",
    "networkTimeoutSeconds": 15,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 30,
      maxAgeSeconds: 43200
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^\/api\/manga\/image/i, new workbox.CacheFirst({
    "cacheName": "soraka-manga-pages-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 200,
      maxAgeSeconds: 604800
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^\/(assets|src\/assets)\/.*/i, new workbox.CacheFirst({
    "cacheName": "soraka-static-assets-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 60,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
