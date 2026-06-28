/**
 * BLOCK 10 — AI / CROW Module (updated)
 * File: core/ai.js
 *
 * Changes from v1:
 *   - Added search_metadata tool (queries metadata.json topic index)
 *   - Added find_topic tool (look up by combined ID e.g. ACYBED)
 *   - Added get_shelf_index tool (full metadata.json for a shelf)
 *   - System prompt now injects metadata context alongside page tree
 */

const Anthropic = require('@anthropic-ai/sdk')
const station   = require('./station')
const MSG       = require('./messages')
const db        = require('./database')
const doc       = require('./document')
const meta      = require('./metadata')

const client = new Anthropic()  // reads ANTHROPIC_API_KEY from env

let currentPageId    = null
let currentTree      = null
let currentShelfId   = null
let currentShortId   = null

function init() { console.log('[AI] CROW ready') }

station.on(MSG.DOC_LOADED, ({ page_id, tree, page_short_id }) => {
  currentPageId  = page_id
  currentTree    = tree
  currentShortId = page_short_id
  // Resolve shelf from DB
  const page = db.getPage(page_id)
  if (page) currentShelfId = page.shelf_id
})

// ── TOOL DEFINITIONS ───────────────────────────────────────────────────────
const TOOLS = [
  {
    name: 'insert_node',
    description: 'Insert a new block node into the current page.',
    input_schema: {
      type: 'object',
      properties: {
        type:      { type: 'string', enum: ['h1','h2','h3','text','bullet_item','callout','divider','formula_static','toggle'] },
        content:   { type: 'string' },
        parent_id: { type: 'string', description: 'Parent node nanoid. Omit for root.' },
        order:     { type: 'number', description: 'Position in parent children. 0 = first.' },
      },
      required: ['type'],
    },
  },
  {
    name: 'update_node',
    description: 'Update the text content of an existing node.',
    input_schema: {
      type: 'object',
      properties: {
        node_id: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['node_id', 'content'],
    },
  },
  {
    name: 'delete_node',
    description: 'Delete a node and all its children.',
    input_schema: {
      type: 'object',
      properties: { node_id: { type: 'string' } },
      required: ['node_id'],
    },
  },
  {
    name: 'add_tag',
    description: 'Add a semantic tag to a specific node.',
    input_schema: {
      type: 'object',
      properties: {
        node_id: { type: 'string' },
        tag:     { type: 'string', description: 'Lowercase hyphenated. e.g. phase-change' },
      },
      required: ['node_id', 'tag'],
    },
  },
  {
    name: 'get_page_tree',
    description: 'Get the full node tree of the current or a specific page.',
    input_schema: {
      type: 'object',
      properties: {
        page_id: { type: 'string', description: 'Omit to use current page.' },
      },
    },
  },
  {
    name: 'search_pages',
    description: 'Full-text search across all loaded page trees in current shelf.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'search_metadata',
    description: 'Search the shelf topic index (metadata.json) by topic name or tag. Returns topic IDs, page locations, tags, and linked topics. Faster than search_pages for finding where a concept lives.',
    input_schema: {
      type: 'object',
      properties: {
        shelf_id: { type: 'string', description: 'Omit to use current shelf.' },
        query:    { type: 'string' },
      },
      required: ['query'],
    },
  },
  {
    name: 'find_topic',
    description: 'Look up a specific topic by its 6-char combined ID (e.g. ACYBED). Returns full topic record including subtopics and linked topics.',
    input_schema: {
      type: 'object',
      properties: {
        shelf_id:    { type: 'string', description: 'Omit to use current shelf.' },
        combined_id: { type: 'string', description: 'e.g. ACYBED' },
      },
      required: ['combined_id'],
    },
  },
  {
    name: 'get_shelf_index',
    description: 'Get the full metadata.json index for a shelf — all pages, topics, and tags in one object.',
    input_schema: {
      type: 'object',
      properties: {
        shelf_id: { type: 'string', description: 'Omit to use current shelf.' },
      },
    },
  },
  {
    name: 'list_shelves',
    description: 'List all available shelves.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'list_pages',
    description: 'List all pages in a shelf.',
    input_schema: {
      type: 'object',
      properties: { shelf_id: { type: 'string' } },
      required: ['shelf_id'],
    },
  },
  {
    name: 'create_page',
    description: 'Create a new page in a shelf.',
    input_schema: {
      type: 'object',
      properties: {
        shelf_id: { type: 'string' },
        title:    { type: 'string' },
        icon:     { type: 'string' },
      },
      required: ['shelf_id', 'title'],
    },
  },
  {
    name: 'pull_shelf',
    description: 'Pull the latest version of a shared shelf from its owner.',
    input_schema: {
      type: 'object',
      properties: {
        shelf_id: { type: 'string' },
        peer_id:  { type: 'string' },
      },
      required: ['shelf_id', 'peer_id'],
    },
  },
]

// ── QUERY HANDLER ──────────────────────────────────────────────────────────
station.on(MSG.AI_QUERY, async ({ prompt, page_id, tree }) => {
  if (page_id) currentPageId = page_id
  if (tree)    currentTree   = tree

  station.emit(MSG.AI_THINKING)
  station.emit(MSG.UI_LOADING, { key: 'ai', active: true })

  // Build metadata context for system prompt
  const shelfMeta = currentShelfId ? meta.getMeta(currentShelfId) : null
  const metaContext = shelfMeta
    ? `\nShelf index (metadata.json) summary:\nPages: ${JSON.stringify(shelfMeta.pages)}\nTopic count: ${Object.keys(shelfMeta.topics).length}\nTags: ${JSON.stringify(shelfMeta.tags)}`
    : ''

  const systemPrompt = `You are CROW, an intelligent assistant inside Structra — a peer-to-peer knowledge tool.

You can read and modify the document the user has open using the provided tools.

Document structure:
- Nodes have: id (nanoid), type, content, tags[], children[] (child nanoids)
- Types: h1 (page title), h2 (topic), h3 (subtopic), text, bullet_item, toggle, formula_static, callout, divider
- H1/H2 nodes automatically get topic IDs in the shelf metadata index

Current page ID:    ${currentPageId || 'none'}
Current page title: ${currentTree?.title || 'none'}
Current short ID:   ${currentShortId || 'none'}
Current shelf ID:   ${currentShelfId || 'none'}
${metaContext}

Page nodes (first 30):
${currentTree ? JSON.stringify(currentTree.nodes?.slice(0, 30), null, 2) : 'not loaded'}

Rules:
- Always use tools to modify — never just describe changes.
- After all tool calls, give a brief plain-text summary.
- Use search_metadata before search_pages — it's faster for finding topics.
- Use find_topic when you have a combined ID (e.g. ACYBED).`

  const messages = [{ role: 'user', content: prompt }]

  try {
    let looping = true
    while (looping) {
      const response = await client.messages.create({
        model:      'claude-sonnet-4-5',
        max_tokens: 2048,
        system:     systemPrompt,
        tools:      TOOLS,
        messages,
      })

      if (response.stop_reason === 'tool_use') {
        const toolResults = []
        for (const block of response.content) {
          if (block.type !== 'tool_use') continue
          station.emit(MSG.AI_TOOL_CALL, { tool: block.name, args: block.input })
          const result = await _executeTool(block.name, block.input)
          station.emit(MSG.AI_TOOL_RESULT, { tool: block.name, result })
          toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) })
        }
        messages.push({ role: 'assistant', content: response.content })
        messages.push({ role: 'user',      content: toolResults })
      } else {
        const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('\n')
        station.emit(MSG.AI_RESPONSE, { text })
        looping = false
      }
    }
  } catch (err) {
    console.error('[AI] Error:', err.message)
    station.emit(MSG.AI_ERROR, { reason: err.message })
    station.emit(MSG.UI_TOAST, { message: `CROW error: ${err.message}`, type: 'error' })
  } finally {
    station.emit(MSG.UI_LOADING, { key: 'ai', active: false })
  }
})

// ── TOOL EXECUTOR ──────────────────────────────────────────────────────────
function _executeTool(name, args) {
  return new Promise(resolve => {
    const timeout = setTimeout(() => resolve({ error: 'Tool timed out' }), 15000)
    const done    = r => { clearTimeout(timeout); resolve(r) }

    switch (name) {
      case 'insert_node':
        station.once(MSG.DOC_SAVED, () => done({ success: true }))
        station.emit(MSG.DOC_INSERT_NODE, {
          page_id:   currentPageId,
          node:      { type: args.type, content: args.content || '' },
          parent_id: args.parent_id || null,
          order:     args.order || 0,
        })
        break

      case 'update_node':
        station.once(MSG.DOC_SAVED, () => done({ success: true }))
        station.emit(MSG.DOC_UPDATE_NODE, { page_id: currentPageId, node_id: args.node_id, content: args.content })
        break

      case 'delete_node':
        station.once(MSG.DOC_SAVED, () => done({ success: true }))
        station.emit(MSG.DOC_DELETE_NODE, { page_id: currentPageId, node_id: args.node_id })
        break

      case 'add_tag':
        station.once(MSG.DOC_SAVED, () => done({ success: true }))
        station.emit(MSG.DOC_ADD_TAG, { page_id: currentPageId, node_id: args.node_id, tag: args.tag })
        break

      case 'get_page_tree': {
        const pid  = args.page_id || currentPageId
        const tree = doc.getTree(pid)
        done({ page_id: pid, tree })
        break
      }

      case 'search_pages':
        done(_searchPages(args.query))
        break

      case 'search_metadata': {
        const shelfId = args.shelf_id || currentShelfId
        if (!shelfId) { done({ error: 'No shelf loaded' }); break }
        station.once(MSG.METADATA_RESULT, data => done(data))
        station.emit(MSG.METADATA_QUERY, { shelf_id: shelfId, query: args.query })
        break
      }

      case 'find_topic': {
        const shelfId = args.shelf_id || currentShelfId
        if (!shelfId) { done({ error: 'No shelf loaded' }); break }
        const shelfMeta = meta.getMeta(shelfId)
        if (!shelfMeta) { done({ error: 'Metadata not loaded' }); break }
        const topic = shelfMeta.topics[args.combined_id]
        done(topic
          ? { combined_id: args.combined_id, ...topic, page_name: shelfMeta.pages[topic.page] }
          : { error: `Topic ${args.combined_id} not found` })
        break
      }

      case 'get_shelf_index': {
        const shelfId = args.shelf_id || currentShelfId
        if (!shelfId) { done({ error: 'No shelf loaded' }); break }
        done({ shelf_id: shelfId, meta: meta.getMeta(shelfId) })
        break
      }

      case 'list_shelves':
        station.once(MSG.DB_SHELVES, shelves => done({ shelves }))
        station.emit(MSG.DB_LIST_SHELVES, {})
        break

      case 'list_pages':
        station.once(MSG.DB_PAGES, pages => done({ pages }))
        station.emit(MSG.DB_LIST_PAGES, { shelf_id: args.shelf_id })
        break

      case 'create_page':
        station.once(MSG.DB_PAGE_CREATED, page => done({ page }))
        station.emit(MSG.DB_CREATE_PAGE, { shelf_id: args.shelf_id, title: args.title, icon_emoji: args.icon || '📄' })
        break

      case 'pull_shelf':
        station.once(MSG.SYNC_PULL_DONE,  data => done(data))
        station.once(MSG.SYNC_PULL_ERROR, err  => done({ error: err.reason }))
        station.emit(MSG.SYNC_PULL, { shelf_id: args.shelf_id, peer_id: args.peer_id })
        break

      default:
        done({ error: `Unknown tool: ${name}` })
    }
  })
}

// ── FULL-TEXT SEARCH ───────────────────────────────────────────────────────
function _searchPages(query) {
  const q       = query.toLowerCase()
  const shelves = db.getSharedShelves()
  const results = []
  shelves.forEach(shelf => {
    db.getAllPages(shelf.id).forEach(page => {
      const tree = doc.getTree(page.id)
      if (!tree) return
      tree.nodes?.forEach(node => {
        if (node.content?.toLowerCase().includes(q)) {
          results.push({
            page_id:     page.id,
            page_title:  page.title,
            short_id:    page.page_short_id,
            shelf_name:  shelf.name,
            node_id:     node.id,
            node_type:   node.type,
            excerpt:     node.content.slice(0, 120),
          })
        }
      })
    })
  })
  return { results, count: results.length }
}

module.exports = { init }
