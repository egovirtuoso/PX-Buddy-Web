# PX Buddy Web

Public landing page and browser edition for PX Buddy. The main desktop app repository remains private.

- Live landing page: https://px-buddy.pages.dev/
- Open PX Buddy in a browser: https://px-buddy.pages.dev/browser/
- Website source: https://github.com/egovirtuoso/PX-Buddy-Web

## Using tools

Type `/` in Chat to find a tool. Try `Count words: a tiny robot` or `Remove duplicate lines then Sort lines:` followed by a list. Attach a file to see related actions.

## Across Tabs for Edge and Chrome

Download the [extension ZIP](https://px-buddy.pages.dev/browser/px-buddy-extension.zip) from the browser app next to Size or in Settings. Extract it, open the browser's Extensions page, enable Developer mode and choose **Load unpacked**. Select the folder with `manifest.json`. Keep the browser app open to use its tools from the extension. The extension requires access to regular websites to display the companion across tabs.

The site is hosted on Cloudflare Pages. It is deployed by direct upload, so published site changes need to be uploaded again from the `site-deploy` folder; GitHub commits do not deploy automatically.

The browser app stores its data in the user's browser profile. Initial use needs an internet connection; after the app is cached, the interface can launch offline. Some tools need internet. Windows and Mac desktop builds are distributed privately during beta.
