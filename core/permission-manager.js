const fs = require('fs')
const path = require('path')

const ROLES_FILE = path.join(__dirname, 'roles.json')
const PERMS_FILE = path.join(__dirname, 'permissions.json')

let roles = {}
let permissions = {}

function load() {
  try {
    if (fs.existsSync(ROLES_FILE)) {
      roles = JSON.parse(fs.readFileSync(ROLES_FILE, 'utf8'))
    }
    if (fs.existsSync(PERMS_FILE)) {
      permissions = JSON.parse(fs.readFileSync(PERMS_FILE, 'utf8'))
    }
  } catch (err) {
    console.error('[PERMISSION] Failed to load config:', err)
  }
}

function saveRoles() {
  fs.writeFileSync(ROLES_FILE, JSON.stringify(roles, null, 2))
}

function getRole(peerId) {
  // Default to admin for local user if not defined (for development/testing)
  return roles[peerId] || 'admin'
}

function setRole(peerId, role) {
  roles[peerId] = role
  saveRoles()
}

/**
 * Checks if a given command is allowed based on the user's role.
 * Maps high-level command prefixes to simple query filters (can_edit, can_delete, etc.)
 */
function isAllowed(peerId, commandPath) {
  const role = getRole(peerId)
  const perms = permissions[role]
  
  if (!perms) return false // Unknown role
  
  // Workspace management (create/delete racks and shelves)
  if (commandPath.startsWith('workspace/rack/create') || 
      commandPath.startsWith('workspace/shelf/create')) {
    return perms.can_edit
  }
  if (commandPath.startsWith('workspace/rack/delete') || 
      commandPath.startsWith('workspace/shelf/delete')) {
    return perms.can_delete
  }

  // Page management
  if (commandPath.startsWith('workspace/page/create')) {
    return perms.can_edit
  }
  if (commandPath.startsWith('workspace/page/delete')) {
    return perms.can_delete
  }

  // Page Editing (blocks, tags, media)
  if (commandPath.startsWith('page/')) {
    return perms.can_edit
  }

  // Windowing
  if (commandPath.startsWith('system/window/')) {
    return perms.can_read // Anyone who can read can open a window
  }

  // Role/Access management
  if (commandPath.startsWith('access/')) {
    return perms.can_manage_roles
  }

  return false
}

module.exports = {
  load,
  getRole,
  setRole,
  isAllowed
}
