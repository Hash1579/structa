/**
 * BLOCK 01b — Message Constants (updated)
 * File: core/messages.js
 * Added: METADATA_*, SLASH_*, WINDOW_* message types
 */

const MSG = {

  // ── CONFIG ──────────────────────────────────────────────────────────────
  CFG_LOAD:             'cfg:load',
  CFG_LOADED:           'cfg:loaded',
  CFG_SAVE:             'cfg:save',
  CFG_SAVED:            'cfg:saved',

  // ── IDENTITY ────────────────────────────────────────────────────────────
  ID_READY:             'id:ready',

  // ── DATABASE — RACKS ────────────────────────────────────────────────────
  DB_CREATE_RACK:       'db:rack:create',
  DB_RACK_CREATED:      'db:rack:created',
  DB_LIST_RACKS:        'db:rack:list',
  DB_RACKS:             'db:racks',
  DB_DELETE_RACK:       'db:rack:delete',
  DB_RACK_DELETED:      'db:rack:deleted',
  DB_UPDATE_RACK:       'db:rack:update',
  DB_RACK_UPDATED:      'db:rack:updated',

  // ── DATABASE — SHELVES ───────────────────────────────────────────────────
  DB_CREATE_SHELF:      'db:shelf:create',
  DB_SHELF_CREATED:     'db:shelf:created',
  DB_LIST_SHELVES:      'db:shelf:list',
  DB_SHELVES:           'db:shelves',
  DB_UPDATE_SHELF:      'db:shelf:update',
  DB_SHELF_UPDATED:     'db:shelf:updated',
  DB_DELETE_SHELF:      'db:shelf:delete',
  DB_SHELF_DELETED:     'db:shelf:deleted',

  // ── DATABASE — PAGES ────────────────────────────────────────────────────
  DB_CREATE_PAGE:       'db:page:create',
  DB_PAGE_CREATED:      'db:page:created',
  DB_LIST_PAGES:        'db:page:list',
  DB_PAGES:             'db:pages',
  DB_UPDATE_PAGE:       'db:page:update',
  DB_PAGE_UPDATED:      'db:page:updated',
  DB_DELETE_PAGE:       'db:page:delete',
  DB_PAGE_DELETED:      'db:page:deleted',

  // ── DATABASE — USERS ────────────────────────────────────────────────────
  DB_CREATE_USER:       'db:user:create',
  DB_USER_CREATED:      'db:user:created',
  DB_LIST_USERS:        'db:user:list',
  DB_USERS:             'db:users',
  DB_UPDATE_USER:       'db:user:update',
  DB_USER_UPDATED:      'db:user:updated',

  // ── DATABASE — PEERS ────────────────────────────────────────────────────
  DB_SAVE_PEER:         'db:peer:save',
  DB_PEER_SAVED:        'db:peer:saved',
  DB_LIST_PEERS:        'db:peer:list',
  DB_PEERS:             'db:peers',

  // ── DOCUMENT ────────────────────────────────────────────────────────────
  DOC_LOAD:             'doc:load',
  DOC_LOADED:           'doc:loaded',
  DOC_INSERT_NODE:      'doc:insert_node',
  DOC_NODE_INSERTED:    'doc:node_inserted',
  DOC_DELETE_NODE:      'doc:delete_node',
  DOC_NODE_DELETED:     'doc:node_deleted',
  DOC_MOVE_NODE:        'doc:move_node',
  DOC_UPDATE_NODE:      'doc:update_node',
  DOC_ADD_TAG:          'doc:add_tag',
  DOC_REMOVE_TAG:       'doc:remove_tag',
  DOC_TOGGLE_NODE:      'doc:toggle_node',
  DOC_SAVED:            'doc:saved',
  DOC_UNDO:             'doc:undo',
  DOC_REDO:             'doc:redo',

  // ── METADATA (shelf index) ────────────────────────────────────────────
  METADATA_ADD_PAGE:    'meta:add_page',     // payload: { shelf_id, page_short_id, title }
  METADATA_ADD_TOPIC:   'meta:add_topic',    // payload: { shelf_id, page_short_id, node_id, name, type, parent_topic_id }
  METADATA_UPDATE_TOPIC:'meta:update_topic', // payload: { shelf_id, combined_id, name }
  METADATA_REMOVE_TOPIC:'meta:remove_topic', // payload: { shelf_id, combined_id }
  METADATA_ADD_TAG:     'meta:add_tag',      // payload: { shelf_id, combined_id, tag }
  METADATA_LINK_TOPICS: 'meta:link_topics',  // payload: { shelf_id, from_id, to_id }
  METADATA_QUERY:       'meta:query',        // payload: { shelf_id, query }
  METADATA_RESULT:      'meta:result',       // payload: { shelf_id, query, results[] }
  METADATA_GET:         'meta:get',          // payload: { shelf_id }
  METADATA_DATA:        'meta:data',         // payload: { shelf_id, meta }
  METADATA_REBUILD:     'meta:rebuild',      // payload: { shelf_id }
  METADATA_UPDATED:     'meta:updated',      // payload: { shelf_id }
  METADATA_TOPIC_ADDED: 'meta:topic_added',  // payload: { shelf_id, combined_id, topic_id, page_short_id }

  // ── NETWORK — LOCAL (UDP/WiFi) ───────────────────────────────────────────
  NET_LOCAL_START:      'net:local:start',
  NET_LOCAL_STOP:       'net:local:stop',
  NET_LOCAL_PEER_FOUND: 'net:local:peer_found',
  NET_LOCAL_PEER_GONE:  'net:local:peer_gone',

  // ── NETWORK — GLOBAL (WebRTC) ───────────────────────────────────────────
  NET_GLOBAL_START:        'net:global:start',
  NET_GLOBAL_STOP:         'net:global:stop',
  NET_GLOBAL_CONNECTED:    'net:global:connected',
  NET_GLOBAL_PEER_ONLINE:  'net:global:peer_online',
  NET_GLOBAL_PEER_OFFLINE: 'net:global:peer_offline',

  // ── NETWORK — CONNECTIONS ───────────────────────────────────────────────
  NET_CONNECT_PEER:      'net:connect_peer',
  NET_PEER_CONNECTED:    'net:peer_connected',
  NET_PEER_DISCONNECTED: 'net:peer_disconnected',
  NET_SEND:              'net:send',
  NET_RECEIVED:          'net:received',

  // ── SYNC ─────────────────────────────────────────────────────────────────
  SYNC_PUSH:            'sync:push',
  SYNC_PUSH_DONE:       'sync:push_done',
  SYNC_PUSH_ERROR:      'sync:push_error',
  SYNC_PULL:            'sync:pull',
  SYNC_PULL_PROGRESS:   'sync:pull_progress',
  SYNC_PULL_DONE:       'sync:pull_done',
  SYNC_PULL_ERROR:      'sync:pull_error',
  SYNC_ANNOUNCE:        'sync:announce',

  // ── ACCESS ───────────────────────────────────────────────────────────────
  ACCESS_ADD_PEER:      'access:add_peer',
  ACCESS_REMOVE_PEER:   'access:remove_peer',
  ACCESS_LIST:          'access:list',
  ACCESS_LIST_RESULT:   'access:list_result',
  ACCESS_PEER_ADDED:    'access:peer_added',
  ACCESS_PEER_REMOVED:  'access:peer_removed',
  ACCESS_CHECK_INLINE:  'access:check_inline',
  ACCESS_GRANTED:       'access:granted',
  ACCESS_DENIED:        'access:denied',

  // ── SLASH COMMANDS ────────────────────────────────────────────────────
  SLASH_OPEN:           'slash:open',         // payload: { page_id, node_id }
  SLASH_CLOSE:          'slash:close',
  SLASH_SELECT:         'slash:select',       // payload: { command, page_id, node_id }
  SLASH_FILE_DROP:      'slash:file_drop',    // payload: { shelf_id, file_path, type }
  SLASH_FILE_PLACED:    'slash:file_placed',  // payload: { shelf_id, dest_path, node }

  // ── WINDOWS (embedded OS apps) ───────────────────────────────────────
  WINDOW_LAUNCH:        'window:launch',      // payload: { config_ref, shelf_id }
  WINDOW_LAUNCHED:      'window:launched',    // payload: { config_ref, pid }
  WINDOW_CLOSE:         'window:close',       // payload: { config_ref }
  WINDOW_ERROR:         'window:error',       // payload: { config_ref, reason }

  // ── AI / CROW ────────────────────────────────────────────────────────────
  AI_QUERY:             'ai:query',
  AI_THINKING:          'ai:thinking',
  AI_TOOL_CALL:         'ai:tool_call',
  AI_TOOL_RESULT:       'ai:tool_result',
  AI_RESPONSE:          'ai:response',
  AI_ERROR:             'ai:error',

  // ── UI ───────────────────────────────────────────────────────────────────
  UI_READY:             'ui:ready',
  UI_TOAST:             'ui:toast',
  UI_LOADING:           'ui:loading',
}

module.exports = MSG
