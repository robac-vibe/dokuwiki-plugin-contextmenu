# DokuWiki plugin: contextmenu

Right-click menu in the index tree (`?do=index`).

| Right-click on | Action |
|---|---|
| namespace / page | **Search in namespace…**: dialog for a search term, then opens DokuWiki's search results limited to that namespace and its sub-namespaces (`term @ns`) |
| namespace | **New page…**: dialog for the name with a live preview of the page ID, then opens the editor |
| page | **New page…**: same, in the page's namespace |
| page | **Rename…**: new name in the same namespace (move plugin) |
| page | **Move to namespace…**: pick a namespace from a lazy-loading tree, or type one; a new namespace is created if needed (move plugin) |

The menu header shows the item that was clicked. Namespaces where you can't create pages are dimmed in the chooser.
Colors come from the template's `style.ini`, so the menu and dialogs follow the wiki theme.

## Requirements
- DokuWiki (jQuery and jQuery UI ship with it)
- [move plugin](https://www.dokuwiki.org/plugin:move), optional. Without it Rename and Move are hidden.

## Install
Copy this folder to `lib/plugins/contextmenu/`.

## Notes
- Rename and move need a logged-in user with *delete* rights on the source page and *create* rights on the target page.
  The move plugin rewrites links that point to the moved page; it does so lazily, when a linking page is next shown.
- AJAX calls: `plugin_contextmenu_move` (`id`, `newid`, `sectok`) and `plugin_contextmenu_ns` (`ns`, lists readable sub-namespaces).
- The icons are simple line icons drawn for this plugin, as inline SVG in `script.js`.
- Bundled library: [jquery-ui-contextmenu](https://github.com/mar10/jquery-ui-contextmenu) v1.18.1 (MIT), in `script/`.
  DokuWiki merges it into its normal JS bundle, so it adds no extra request.

## License
GPL 2 (see `LICENSE`). The bundled jquery-ui-contextmenu library is MIT licensed.
