/* DOKUWIKI:include script/jquery.ui-contextmenu.min.js */

/**
 * Context menu for the DokuWiki index tree (?do=index)
 *
 * Actions: new page, rename page, move page to namespace (move plugin).
 */
jQuery(function () {
    'use strict';

    var $ = jQuery;
    var $tree = $('#index__tree');
    if (!$tree.length || typeof $tree.contextmenu !== 'function' || typeof $.fn.dialog !== 'function') return;

    var conf = (window.JSINFO && JSINFO.plugin_contextmenu) || {};
    var lang = (window.LANG && LANG.plugins && LANG.plugins.contextmenu) || {};
    var AJAX = DOKU_BASE + 'lib/exe/ajax.php';

    /* ------------------------------------------------------------------ helpers */

    function str(key) {
        return lang[key] || key;
    }

    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
        });
    }

    /** parent namespace of an id ('' for root) */
    function getNs(id) {
        var pos = id.lastIndexOf(':');
        return pos < 0 ? '' : id.substring(0, pos);
    }

    /** last segment of an id */
    function noNs(id) {
        return id.substring(id.lastIndexOf(':') + 1);
    }

    function join(ns, name) {
        return ns ? ns + ':' + name : name;
    }

    /** rough client-side version of DokuWiki's cleanID(), for previews and comparisons only */
    function roughClean(s) {
        return String(s).trim().toLowerCase()
            .replace(/[\s_]+/g, '_')
            .replace(/[\/;]/g, ':')
            .replace(/:{2,}/g, ':')
            .replace(/(^[:._-]+|[:._-]+$)/g, '')
            .replace(/[._-]*:[._-]*/g, ':');
    }

    function indexUrl(ns) {
        return DOKU_BASE + 'doku.php?id=' + encodeURIComponent(JSINFO.id || '') +
            '&do=index&idx=' + encodeURIComponent(ns);
    }

    /* -------------------------------------------------------------------- icons */

    // simple line icons drawn for this plugin (24x24, stroke = currentColor)
    var ICONS = {
        search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/>',
        newpage: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/>' +
            '<path d="M14 3v5h5"/><path d="M12 11.5v6M9 14.5h6"/>',
        rename: '<path d="M4 20h4L18.5 9.5l-4-4L4 16z"/><path d="M12.5 7.5l4 4"/><path d="M14 20h6"/>',
        move: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>' +
            '<path d="M8.5 13.5h7M12.5 10.5l3 3-3 3"/>',
        folder: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>',
        page: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5"/>',
        home: '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/>',
        chevron: '<path d="M9.5 6l6 6-6 6"/>'
    };

    function icon(name) {
        return '<svg class="pcm-icon pcm-icon-' + name + '" viewBox="0 0 24 24" aria-hidden="true" fill="none" ' +
            'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
            ICONS[name] + '</svg>';
    }

    function label(iconName, text) {
        return icon(iconName) + '<span class="pcm-text">' + esc(text) + '</span>';
    }

    /* ------------------------------------------------------------------- dialog */

    /**
     * Open a modal dialog
     *
     * @param {object} opts title, body (jQuery), ok (button label), submit(api), open(api)
     */
    function openDialog(opts) {
        var $dlg = $('<div class="pcm-dialog"></div>')
            .append(opts.body)
            .append('<div class="pcm-error" role="alert"></div>');
        var busy = false;

        var api = {
            $el: $dlg,
            error: function (msg) {
                $dlg.find('.pcm-error').text(msg || '').toggle(!!msg);
            },
            busy: function (on) {
                busy = on;
                $dlg.closest('.ui-dialog').toggleClass('pcm-busy', on)
                    .find('.ui-dialog-buttonpane button').prop('disabled', on);
            },
            close: function () {
                $dlg.dialog('close');
            }
        };

        function submit() {
            if (busy) return;
            api.error('');
            opts.submit(api);
        }

        $dlg.dialog({
            title: opts.title,
            modal: true,
            width: opts.width || 440,
            maxWidth: '95vw',
            resizable: false,
            classes: {'ui-dialog': 'pcm-ui-dialog'},
            buttons: [
                {text: opts.ok, 'class': 'pcm-ok', click: submit},
                {text: str('cancel'), 'class': 'pcm-cancel', click: api.close}
            ],
            open: function () {
                if (opts.open) opts.open(api);
            },
            close: function () {
                $dlg.dialog('destroy').remove();
            }
        });

        $dlg.on('keydown', 'input', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                submit();
            }
        });
        return api;
    }

    /** read-only field showing a namespace */
    function nsField(ns) {
        return $('<div class="pcm-field"></div>').append(
            $('<span class="pcm-label"></span>').text(str('namespace')),
            $('<span class="pcm-chip"></span>').html(label(ns ? 'folder' : 'home', ns || str('root')))
        );
    }

    /** labelled text input */
    function inputField(text, value) {
        var $input = $('<input type="text" class="edit pcm-input" autocomplete="off" spellcheck="false">').val(value);
        var $field = $('<label class="pcm-field"></label>').append(
            $('<span class="pcm-label"></span>').text(text), $input
        );
        return {$field: $field, $input: $input};
    }

    /** live preview of the resulting page id */
    function preview() {
        var $code = $('<code></code>');
        var $el = $('<div class="pcm-preview"></div>').append(
            $('<span class="pcm-label"></span>').text(str('result')), icon('page'), $code
        );
        return {
            $el: $el, set: function (id) {
                $code.text(id || '–');
            }
        };
    }

    /* ----------------------------------------------------------- namespace tree */

    /**
     * Lazy loading namespace chooser
     *
     * @param {function} onPick called with the namespace id when a node is clicked
     */
    function nsTree(onPick) {
        var $box = $('<div class="pcm-tree" role="tree" tabindex="-1"></div>');
        var $root = node({id: '', name: str('root'), children: true, create: true}, true);
        $box.append($('<ul role="group"></ul>').append($root));

        function node(item, isRoot) {
            var $li = $('<li role="treeitem" aria-expanded="false"></li>').data('ns', item.id);
            var $row = $('<div class="pcm-row"></div>').toggleClass('pcm-nocreate', !item.create);
            var $toggle = $('<span class="pcm-toggle"></span>');
            if (item.children) $toggle.html(icon('chevron'));
            else $li.addClass('pcm-leaf');
            $row.append($toggle, $('<span class="pcm-name"></span>')
                .html(label(isRoot ? 'home' : 'folder', item.name)));
            return $li.append($row);
        }

        function find(id) {
            var $n = $box.find('li').filter(function () {
                return $(this).data('ns') === id;
            }).first();
            return $n.length ? $n : null;
        }

        function expand($li, done) {
            done = done || $.noop;
            if ($li.hasClass('pcm-leaf')) return done();
            $li.addClass('pcm-open').attr('aria-expanded', 'true');
            var $ul = $li.children('ul');
            if ($ul.length) {
                $ul.show();
                return done();
            }
            $ul = $('<ul role="group"></ul>')
                .append($('<li class="pcm-loading"></li>').text(str('loading')))
                .appendTo($li);
            $.getJSON(AJAX, {call: 'plugin_contextmenu_ns', ns: $li.data('ns')})
                .done(function (res) {
                    $ul.empty();
                    $.each((res && res.items) || [], function (i, item) {
                        $ul.append(node(item));
                    });
                    if (!$ul.children().length) {
                        $li.addClass('pcm-leaf').removeClass('pcm-open');
                        $li.find('> .pcm-row .pcm-toggle').empty();
                        $ul.remove();
                    }
                })
                .fail(function () {
                    $ul.empty().append($('<li class="pcm-loading"></li>').text(str('err_ajax')));
                })
                .always(done);
        }

        function collapse($li) {
            $li.removeClass('pcm-open').attr('aria-expanded', 'false').children('ul').hide();
        }

        function highlight(id) {
            $box.find('.pcm-row.pcm-selected').removeClass('pcm-selected');
            var $n = find(id);
            if (!$n) return;
            var $row = $n.children('.pcm-row').addClass('pcm-selected');
            // scroll into view inside the box only
            var top = $row.position().top + $box.scrollTop();
            if (top < $box.scrollTop() || top + $row.outerHeight() > $box.scrollTop() + $box.height()) {
                $box.scrollTop(top - $box.height() / 2);
            }
        }

        /** expand the path to a namespace and select it */
        function reveal(id) {
            var parts = id ? id.split(':') : [];
            var i = 0;
            (function step($li) {
                expand($li, function () {
                    if (i >= parts.length) return highlight(id);
                    var $next = find(parts.slice(0, ++i).join(':'));
                    if ($next) step($next);
                    else highlight(id);
                });
            })($root);
        }

        $box.on('click', '.pcm-toggle', function (e) {
            e.stopPropagation();
            var $li = $(this).closest('li');
            if ($li.hasClass('pcm-open')) collapse($li);
            else expand($li);
        });
        $box.on('click', '.pcm-row', function () {
            var $li = $(this).closest('li');
            highlight($li.data('ns'));
            onPick($li.data('ns'));
        });
        $box.on('dblclick', '.pcm-row', function () {
            var $li = $(this).closest('li');
            if ($li.hasClass('pcm-open')) collapse($li);
            else expand($li);
        });

        return {$el: $box, reveal: reveal, highlight: highlight};
    }

    /* ------------------------------------------------------------------ actions */

    function moveRequest(dlg, id, newid) {
        dlg.busy(true);
        $.post(AJAX, {
            call: 'plugin_contextmenu_move',
            id: id,
            newid: newid,
            sectok: conf.sectok
        }, null, 'json').done(function (res) {
            if (res && res.ok) {
                window.location.href = indexUrl(getNs(res.newid));
            } else {
                dlg.busy(false);
                dlg.error((res && res.error) || str('err_ajax'));
            }
        }).fail(function () {
            dlg.busy(false);
            dlg.error(str('err_ajax'));
        });
    }

    function newPage(t) {
        var name = inputField(str('pagename'), '');
        var pv = preview();
        var update = function () {
            pv.set(roughClean(name.$input.val()) ? join(t.ns, roughClean(name.$input.val())) : '');
        };
        name.$input.on('input', update);
        update();

        openDialog({
            title: str('newpage_title'),
            ok: str('create'),
            body: [nsField(t.ns), name.$field, pv.$el],
            open: function () {
                name.$input.trigger('focus');
            },
            submit: function (dlg) {
                var val = name.$input.val().trim();
                if (!roughClean(val)) return dlg.error(str('err_empty'));
                dlg.busy(true);
                window.location.href = DOKU_BASE + 'doku.php?id=' +
                    encodeURIComponent(join(t.ns, val)) + '&do=edit';
            }
        });
    }

    /** fulltext search limited to a namespace: opens DokuWiki's search results ("query @ns") */
    function searchNs(t) {
        var q = inputField(str('search_query'), '');
        var scope = t.ns ? ' @' + t.ns : '';

        openDialog({
            title: str('search_title'),
            ok: str('do_search'),
            body: [nsField(t.ns), q.$field, $('<div class="pcm-hint"></div>').text(str('search_hint'))],
            open: function () {
                q.$input.trigger('focus');
            },
            submit: function (dlg) {
                var val = q.$input.val().trim();
                if (!val) return dlg.error(str('err_query'));
                dlg.busy(true);
                window.location.href = DOKU_BASE + 'doku.php?id=' + encodeURIComponent(JSINFO.id || '') +
                    '&do=search&q=' + encodeURIComponent(val + scope);
            }
        });
    }

    function renamePage(t) {
        var name = inputField(str('newname'), noNs(t.id));
        var pv = preview();
        var update = function () {
            var n = roughClean(name.$input.val());
            pv.set(n ? join(t.ns, n) : '');
        };
        name.$input.on('input', update);
        update();

        openDialog({
            title: str('rename_title'),
            ok: str('do_rename'),
            body: [nsField(t.ns), name.$field, pv.$el],
            open: function () {
                name.$input.trigger('focus').trigger('select');
            },
            submit: function (dlg) {
                var val = name.$input.val().trim();
                if (!roughClean(val)) return dlg.error(str('err_empty'));
                if (roughClean(val) === noNs(t.id)) return dlg.error(str('err_same'));
                moveRequest(dlg, t.id, join(t.ns, val));
            }
        });
    }

    function movePage(t) {
        var ns = inputField(str('target_ns'), t.ns);
        var pv = preview();
        var tree = nsTree(function (picked) {
            ns.$input.val(picked);
            update();
        });
        var update = function () {
            pv.set(join(roughClean(ns.$input.val()), noNs(t.id)));
        };
        ns.$input.on('input', function () {
            update();
            tree.highlight(roughClean(ns.$input.val()));
        });
        update();

        openDialog({
            title: str('move_title'),
            ok: str('do_move'),
            width: 480,
            body: [
                $('<div class="pcm-field"></div>').append(
                    $('<span class="pcm-label"></span>').text(str('pagename')),
                    $('<span class="pcm-chip"></span>').html(label('page', t.id))
                ),
                ns.$field,
                $('<div class="pcm-hint"></div>').text(str('ns_hint')),
                tree.$el,
                pv.$el
            ],
            open: function () {
                tree.reveal(t.ns);
                ns.$input.trigger('focus').trigger('select');
            },
            submit: function (dlg) {
                var target = roughClean(ns.$input.val());
                if (target === t.ns) return dlg.error(str('err_same'));
                moveRequest(dlg, t.id, join(ns.$input.val().trim().replace(/^:+|:+$/g, ''), noNs(t.id)));
            }
        });
    }

    /* --------------------------------------------------------------------- menu */

    /** read the "idx" query parameter of a link */
    function idxParam(href) {
        var m = /[?&]idx=([^&#]*)/.exec(href || '');
        return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
    }

    /**
     * Describe the clicked link
     *
     * @returns {{type: string, id: string, ns: string}}
     */
    function target($a) {
        if ($a.hasClass('idx_dir')) {
            var ns = $a.attr('title') || idxParam($a.attr('href'));
            return {type: 'ns', id: ns, ns: ns};
        }
        var id = $a.attr('title') || '';
        return {type: 'page', id: id, ns: getNs(id)};
    }

    var current = null;

    $tree.contextmenu({
        delegate: 'a.idx_dir, a.wikilink1',
        addClass: 'ui-contextmenu pcm-menu',
        autoFocus: true,
        menu: [
            // non-empty title: jQuery UI turns items without text into divider lines
            {title: label('page', '…'), cmd: 'header', disabled: true, addClass: 'pcm-header'},
            {title: label('search', str('search')), cmd: 'search'},
            {title: label('newpage', str('newpage')), cmd: 'newpage'},
            {title: label('rename', str('rename')), cmd: 'rename'},
            {title: label('move', str('move')), cmd: 'move'}
        ],
        beforeOpen: function (event, ui) {
            current = target(ui.target.closest('a'));
            var isPage = current.type === 'page';
            $tree.contextmenu('setTitle', 'header',
                label(isPage ? 'page' : (current.id ? 'folder' : 'home'), current.id || str('root')));
            $tree.contextmenu('showEntry', 'rename', isPage && !!conf.move);
            $tree.contextmenu('showEntry', 'move', isPage && !!conf.move);
        },
        select: function (event, ui) {
            if (!current) return;
            if (ui.cmd === 'search') searchNs(current);
            else if (ui.cmd === 'newpage') newPage(current);
            else if (ui.cmd === 'rename') renamePage(current);
            else if (ui.cmd === 'move') movePage(current);
        }
    });
});
