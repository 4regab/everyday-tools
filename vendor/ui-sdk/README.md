UI SDK, web components build: https://github.com/vercel-labs/ui (npm: @ui-sdk/web and @ui-sdk/core, version 0.1.0-beta.23).
Copied as-is from the package's `browser/web/` folder (plain ES modules, no build step): tabs, collapsible and segmented-control, with the shared files they import (`chunks/`).
License: Apache License 2.0 (LICENSE in this folder). The files make no network requests and contain no web addresses.
To update: `npm pack @ui-sdk/web`, unpack, and copy the same three files and the `chunks/` files they import.
