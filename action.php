<?php

use dokuwiki\Extension\ActionPlugin;
use dokuwiki\Extension\Event;
use dokuwiki\Extension\EventHandler;

/**
 * DokuWiki Plugin contextmenu (Action Component)
 *
 * Provides JSINFO flags for the index tree context menu and AJAX endpoints:
 *  - plugin_contextmenu_move: move/rename a page via the move plugin
 *  - plugin_contextmenu_ns:   list sub-namespaces for the namespace chooser
 *
 * @license GPL 2 http://www.gnu.org/licenses/gpl-2.0.html
 */
class action_plugin_contextmenu extends ActionPlugin
{
    /** @inheritdoc */
    public function register(EventHandler $controller)
    {
        $controller->register_hook('DOKUWIKI_STARTED', 'AFTER', $this, 'handleStarted');
        $controller->register_hook('AJAX_CALL_UNKNOWN', 'BEFORE', $this, 'handleAjax');
    }

    /**
     * Expose capabilities and the security token to the JavaScript
     *
     * @param Event $event
     */
    public function handleStarted(Event $event)
    {
        global $JSINFO, $INPUT;

        $JSINFO['plugin_contextmenu'] = [
            'move' => $INPUT->server->str('REMOTE_USER') !== '' && $this->getMoveHelper() !== null,
            'sectok' => getSecurityToken(),
        ];
    }

    /**
     * Dispatch our AJAX calls
     *
     * @param Event $event
     */
    public function handleAjax(Event $event)
    {
        switch ($event->data) {
            case 'plugin_contextmenu_move':
                $result = $this->movePage();
                break;
            case 'plugin_contextmenu_ns':
                $result = $this->listNamespaces();
                break;
            default:
                return;
        }
        $event->preventDefault();
        $event->stopPropagation();

        header('Content-Type: application/json');
        echo json_encode($result);
    }

    /**
     * Validate the request and move (or rename) a page
     *
     * Parameters: id (source page), newid (full target page id)
     *
     * @return array response data
     */
    protected function movePage()
    {
        global $INPUT, $MSG;

        if (!checkSecurityToken()) {
            return $this->fail($this->getLang('err_sectok'));
        }

        $move = $this->getMoveHelper();
        if ($move === null) {
            return $this->fail($this->getLang('err_nomove'));
        }

        $src = cleanID($INPUT->post->str('id'));
        $dst = cleanID($INPUT->post->str('newid'));
        if ($src === '' || $dst === '') {
            return $this->fail($this->getLang('err_noid'));
        }
        if ($dst === $src) {
            return $this->fail($this->getLang('err_same'));
        }
        if (!page_exists($src)) {
            return $this->fail(sprintf($this->getLang('err_nosrc'), $src));
        }
        if (page_exists($dst)) {
            return $this->fail(sprintf($this->getLang('err_exists'), $dst));
        }
        if (auth_quickaclcheck($src) < AUTH_DELETE) {
            return $this->fail(sprintf($this->getLang('err_aclsrc'), $src));
        }
        if (auth_quickaclcheck($dst) < AUTH_CREATE) {
            return $this->fail(sprintf($this->getLang('err_acldst'), $dst));
        }

        $before = is_array($MSG) ? count($MSG) : 0;
        $moved = $move->movePage($src, $dst);
        clearstatcache();
        // movePage() may report success even if writing a file failed, so verify the result
        if ($moved && page_exists($dst) && !page_exists($src)) {
            return ['ok' => true, 'newid' => $dst];
        }

        // collect error messages the move plugin produced
        $errors = [];
        if (is_array($MSG)) {
            foreach (array_slice($MSG, $before) as $msg) {
                if (($msg['lvl'] ?? '') === 'error') $errors[] = strip_tags($msg['msg']);
            }
        }
        if (!$errors && $moved) {
            $errors[] = sprintf($this->getLang('err_incomplete'), $src, $dst);
        }
        return $this->fail($errors ? implode("\n", $errors) : $this->getLang('err_failed'));
    }

    /**
     * List the direct sub-namespaces of a namespace the user may read
     *
     * Parameter: ns ('' for root)
     *
     * @return array response data
     */
    protected function listNamespaces()
    {
        global $INPUT, $conf;

        $ns = cleanID($INPUT->str('ns'));
        $dir = $conf['datadir'];
        if ($ns !== '') $dir .= '/' . utf8_encodeFN(str_replace(':', '/', $ns));

        $items = [];
        if (is_dir($dir)) {
            foreach (scandir($dir) as $entry) {
                if ($entry[0] === '.' || !is_dir("$dir/$entry")) continue;
                $name = utf8_decodeFN($entry);
                $id = ($ns !== '' ? "$ns:" : '') . $name;
                $perm = auth_quickaclcheck("$id:*");
                if ($perm < AUTH_READ) continue;
                $items[] = [
                    'id' => $id,
                    'name' => $name,
                    'children' => (bool)glob("$dir/$entry/*", GLOB_ONLYDIR),
                    'create' => $perm >= AUTH_CREATE,
                ];
            }
        }
        usort($items, static fn($a, $b) => strnatcasecmp($a['name'], $b['name']));

        return ['ok' => true, 'items' => $items];
    }

    /**
     * @param string $error
     * @return array
     */
    protected function fail($error)
    {
        return ['ok' => false, 'error' => $error];
    }

    /**
     * @return helper_plugin_move_op|null
     */
    protected function getMoveHelper()
    {
        $helper = plugin_load('helper', 'move_op');
        return $helper ?: null;
    }
}
