'use strict'

const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const map = new Image()
map.src = 'map-concept.png'

const tile = 78
const camera = { x: 65, y: -255 }
let pan = null
let socket, retry, joinTimeout
let players = []
let you = null
let route = null
let seq = 0
let status = 'Connecting…'

function connect() {
  route = null
  clearTimeout(retry)
  const ws = new WebSocket('wss://brlw62h2yi.execute-api.eu-north-1.amazonaws.com/dev')
  socket = ws
  status = 'Joining factory…'
  draw()
  joinTimeout = setTimeout(() => ws.close(), 15000)
  ws.onopen = () => ws.send(JSON.stringify({ action: 'game', type: 'JOIN' }))
  ws.onmessage = event => {
    if (socket !== ws) return
    const world = JSON.parse(event.data)
    if (world.type === 'PONG') return
    if (world.type !== 'WORLD') {
      status = 'Server error · reconnecting…'
      draw()
      ws.close()
      return
    }
    clearTimeout(joinTimeout)
    const previous = new Map(players.map(p => [p.id, p]))
    const now = performance.now()
    players = world.players.map(p => {
      const old = previous.get(p.id)
      if (!old) return { ...p, facing: 'right', start: -Infinity }
      const dx = p.x - old.x, dy = p.y - old.y
      if (!dx && !dy) return old
      const facing = dx ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
      return { ...p, facing, dx, dy, start: Math.abs(dx) + Math.abs(dy) === 1 ? now : -Infinity }
    })
    you = world.you
    status = ''
    draw()
  }
  ws.onclose = () => {
    if (socket !== ws) return
    clearTimeout(joinTimeout)
    players = []
    you = null
    route = null
    seq = 0
    status = 'Disconnected · retrying…'
    draw()
    retry = setTimeout(connect, 3000)
  }
}

function walkTo(x, y) {
  if (!you || socket.readyState !== WebSocket.OPEN || !walkable(x, y)) return
  socket.send(JSON.stringify({ action: 'game', type: 'MOVE', x, y, seq: ++seq }))
  route = routeTo(x, y)
  draw()
}

// Match Tile.Walkable and the reverse search order in the C# consumer.
function walkable(x, y) {
  if (y >= 3 && y <= 6) return x === 9
  if (y === 7) return (x >= 3 && x <= 6) || x === 9 || (x >= 12 && x <= 15)
  if (y === 8) return x >= 3 && x <= 17
  if (y === 9) return (x >= 3 && x <= 6) || x === 14 || x === 15
  return y === 10 && x >= 12 && x <= 15
}

function routeTo(x, y) {
  const end = { x, y, next: null }
  const steps = new Map([[x + ',' + y, end]])
  const pending = [end]
  for (const step of pending) {
    for (const [dx, dy] of [[1,0], [-1,0], [0,1], [0,-1]]) {
      const nx = step.x + dx, ny = step.y + dy
      const key = nx + ',' + ny
      if (!walkable(nx, ny) || steps.has(key)) continue
      const neighbor = { x: nx, y: ny, next: step }
      steps.set(key, neighbor)
      pending.push(neighbor)
    }
  }
  return steps
}

function drawRoute() {
  if (!route) return
  const me = players.find(p => p.id === you)
  let step = me && route.get(me.x + ',' + me.y)
  if (!step) return
  if (!step.next && me.progress === 1) {
    route = null
    return
  }

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(me.px, me.py)
  ctx.lineTo((step.x + .5) * tile, (step.y + .5) * tile)
  while (step.next) {
    step = step.next
    ctx.lineTo((step.x + .5) * tile, (step.y + .5) * tile)
  }
  ctx.setLineDash([12, 14])
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#071814dc'
  ctx.lineWidth = 8
  ctx.stroke()
  ctx.strokeStyle = '#a4ffcf'
  ctx.lineWidth = 4
  ctx.stroke()

  ctx.translate((step.x + .5) * tile, (step.y + .5) * tile)
  ctx.setLineDash([])
  ctx.fillStyle = '#69ffc639'
  ctx.fillRect(-34, -34, 68, 68)
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(-16, -34)
    ctx.lineTo(-34, -34)
    ctx.lineTo(-34, -16)
    ctx.rotate(Math.PI / 2)
  }
  ctx.shadowColor = '#071814'
  ctx.shadowBlur = 5
  ctx.stroke()
  ctx.fillStyle = ctx.strokeStyle
  ctx.rotate(Math.PI / 4)
  ctx.fillRect(-7, -7, 14, 14)
  ctx.restore()
}

function resize() {
  const { width, height } = canvas.getBoundingClientRect()
  const scale = Math.max(width / 1672, height / 1500)
  const w = Math.round(width / scale), h = Math.round(height / scale)
  const me = players.find(p => p.id === you)
  const focusX = ((me?.x ?? 4) + .5) * tile
  const focusY = ((me?.y ?? 8) + .5) * tile
  camera.x = Math.round(Math.max(tile - focusX, Math.min(w - tile - focusX, camera.x + (w - canvas.width) / 2)))
  camera.y = Math.round(Math.max(tile - focusY, Math.min(h - tile - focusY, camera.y + (h - canvas.height) / 2)))
  canvas.width = w
  canvas.height = h
  ctx.imageSmoothingEnabled = false
  draw()
}

function drawBackdrop() {
  ctx.fillStyle = '#0b1017'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (let x = camera.x % tile; x < canvas.width; x += tile) {
    for (let y = camera.y % tile; y < canvas.height; y += tile) {
      ctx.fillStyle = '#101720'
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2)
      ctx.fillStyle = '#202935'
      ctx.fillRect(x + 5, y + 5, 3, 3)
      ctx.fillRect(x + tile - 8, y + tile - 8, 3, 3)
    }
  }
}

let frame = null
function draw() {
  const now = performance.now()
  for (const p of players) {
    p.progress = Math.min(1, (now - p.start) / 540)
    p.px = (p.x + .5 - (p.dx || 0) * (1 - p.progress)) * tile
    p.py = (p.y + .5 - (p.dy || 0) * (1 - p.progress)) * tile
  }
  if (frame === null && players.some(p => p.progress < 1)) {
    frame = requestAnimationFrame(() => { frame = null; draw() })
  }
  drawBackdrop()
  ctx.save()
  ctx.translate(camera.x, camera.y)
  ctx.save()
  ctx.scale(tile / 60, tile / 60)
  ctx.translate(6, -34)
  ctx.drawImage(map, 0, 0, 1275, 878, 0, 0, 1275, 878)
  // Patch over the example item, path and character painted into the map.
  ctx.drawImage(map, 193, 668, 73, 36, 258, 638, 68, 39)
  ctx.drawImage(map, 462, 427, 69, 55, 462, 474, 69, 55)
  ctx.translate(450, 513)
  ctx.rotate(-Math.PI / 2)
  ctx.drawImage(map, 536, 272, 66, 231, -66, 0, 66, 269)
  ctx.restore()

  drawRoute()
  const groups = new Map()
  for (const player of players) {
    const key = Math.floor(player.px / tile) + ',' + Math.floor(player.py / tile)
    if (!groups.has(key)) groups.set(key, { body: player, members: [] })
    const group = groups.get(key)
    // Keep the longest-standing worker still, even between a passerby's steps.
    if (player.progress === 1 && player.start < group.body.start) group.body = player
    if (player.id === you) group.members.unshift(player)
    else group.members.push(player)
  }
  const visible = [...groups.values()].sort((a, b) => a.body.py - b.body.py)
  for (const group of visible) drawPlayer(group)
  // Keep the local tag readable even while two workers pass each other.
  for (const group of visible) if (group.members[0].id !== you) drawNames(group)
  for (const group of visible) if (group.members[0].id === you) drawNames(group)
  ctx.restore()
  if (status) {
    ctx.fillStyle = '#090e14ed'
    ctx.fillRect(20, 20, 400, 50)
    ctx.fillStyle = '#f2e4c4'
    ctx.font = '22px monospace'
    ctx.fillText(status, 36, 52)
  }
}

function drawNames({ body: player, members }) {
  ctx.save()
  ctx.translate(Math.round(player.px), Math.round(player.py) - 74)
  ctx.textAlign = 'center'
  ctx.font = 'bold 18px monospace'
  members.forEach((p, index) => {
    const local = p.id === you
    const label = local ? 'YOU' : p.id.slice(0, 4).toUpperCase()
    ctx.fillStyle = '#090e14e6'
    ctx.fillRect(-28, -29 - index * 25, 56, 23)
    ctx.fillStyle = local ? '#99e7be' : '#ffc552'
    ctx.fillText(label, 0, -11 - index * 25)
  })
  ctx.restore()
}

function drawPlayer({ body: player, members }) {
  ctx.save()
  ctx.translate(Math.round(player.px), Math.round(player.py) - 74)
  ctx.beginPath()
  ctx.ellipse(0, 102, 24, 7, 0, 0, Math.PI * 2)
  ctx.strokeStyle = members[0].id === you ? '#99e7be' : '#ffc552'
  ctx.lineWidth = 3
  ctx.stroke()

  drawWorker(player.facing, player.progress)
  ctx.restore()
}

// Pixel layers share the same palette and pivot at the worker's boots.
const colors = {
  k:'#100f14', b:'#21242a', s:'#39434a', l:'#637076', w:'#abb6a2',
  r:'#643817', o:'#ae611b', y:'#e69b23', h:'#ffcc43', f:'#fff29c',
  t:'#81523b', p:'#d89a61', g:'#465043', m:'#788068', a:'#9ddbd4'
}
function pixels(x, y, rows) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === '.') continue
      ctx.fillStyle = colors[row[i]]
      ctx.fillRect(x + i, y + j, 1, 1)
    }
  })
}

function drawWorker(facing, progress) {
  const side = facing === 'left' || facing === 'right'
  const back = facing === 'up'
  const phase = progress * Math.PI * 2
  const stride = Math.sin(phase)
  const bob = Math.round(Math.abs(stride) * 1.5)
  ctx.translate(0, 105)
  ctx.scale(facing === 'left' ? -2.5 : 2.5, 2.5)
  for (const sign of [-1, 1]) {
    const swing = sign * stride
    const lift = Math.round(Math.max(0, swing) * 3)
    const x = side ? Math.round(sign + swing * 5) : sign * 3
    pixels((side ? Math.round((sign + x) / 2) : x) - 3, -18 - bob, [
      'kssslk','klsbbk','ksssbk','kbsbbk','ksssbk','kblssk','kssbbk','kbbbk.'
    ])
    pixels(x - 3, -12 - lift, [
      'ksssbk','klssbk','kbsbbk','ksssbk','kbssbk','kbbkbk','krrrbk',
      'kbbssk','kbsbbkkk','kbbbsllk','kbbbbbbk','kkkkkkkk'
    ])
  }
  ctx.translate(0, -bob)
  function arm(x, swing) {
    pixels(x, -30, ['.kkk.','kyhhk','khyok','kyyok','kookk','khyok','kffhk','kyyok'])
    pixels(x + Math.round(swing / 2), -24, ['khyok','kyook','koyok','khyok','kyook','krrrk'])
    pixels(x + swing, -20, ['kyyok','krrrk','kllsk','kssbk','kbbbk','.kkk.'])
  }
  const swing = Math.round(stride * 3)
  if (side) arm(3, swing)
  pixels(-6, -32, [
    '...kkkkkk...','.koyhhhhyyk.','koyyohhoyyok','khybkhybkyok',
    'kyybkyybkyok','koybkhybkyok','kyybkyybkyok','kookbyybkook',
    'kffwhffhwfhk','kyyokyyokyok','koyykhykyook','koyokyokyork',
    'krrrbrbrrrkk','kbbsswwssbbk','ksbbkllkbbsk','kkkkkkkkkkkk'
  ])
  if (back || side) {
    pixels(side ? -10 : -6, -30, [
      '.kkkkkkkkkk.','kmmgggggggsk','kggmgggggssk','klmmmmmgggsk',
      'ksgggggggssk','kbbbwbbbwbbk','ksgglggglssk','kgsssssssssk',
      'kskmmggggksk','kskgggggskbk','kbkgggssskbk','kbksssssbkbk',
      'kbbbbbbbbbbk','.kkkkkkkkkk.'
    ])
  }
  if (side) arm(-2, -swing)
  else {
    arm(-9, -bob)
    arm(4, bob)
  }
  if (side) ctx.translate(2, 0)
  pixels(-6, -42, [
    '...kkkkkk...', '..koyhhyyk..', '.kyhfhyhyok.', '.khhhhyhyok.',
    '.kyhyhyyook.', 'koyyyyyyyook','khhhhhhhhyhk','kkkkkkkkkkkk'
  ])
  if (side) {
    pixels(5,-36,['hhyk','kkkk'])
    pixels(-5,-34,['kbbsskaalk','kbslbkllsk','kbbsbktppk','kbbbktttk.','.kkbbrkk..'])
  } else if (back) {
    pixels(-5,-34,['kssbbbsssk','kbbblwbbbk','kbbbbbbbbk','.kbsbbbsk.','..kkkkkk..'])
  } else {
    pixels(-5,-34,['kballalabk','ksllbsllsk','kbtpppptbk','.kttpptrk.','..kkkkkk..'])
  }
}

function point(e) {
  const r = canvas.getBoundingClientRect()
  return {
    x: (e.clientX - r.left) * canvas.width / r.width,
    y: (e.clientY - r.top) * canvas.height / r.height
  }
}

function enableControls() {
  canvas.onpointerdown = e => {
    if (!e.isPrimary) return
    const p = point(e)
    if (e.button === 0) {
      walkTo(Math.floor((p.x - camera.x) / tile), Math.floor((p.y - camera.y) / tile))
    } else if (e.button === 1) {
      e.preventDefault()
      canvas.setPointerCapture(e.pointerId)
      pan = { x: p.x - camera.x, y: p.y - camera.y }
      canvas.style.cursor = 'grabbing'
    }
  }
  canvas.onpointermove = e => {
    if (!pan || !canvas.hasPointerCapture(e.pointerId)) return
    const p = point(e)
    camera.x = Math.round(Math.max(-850, Math.min(420, p.x - pan.x)))
    camera.y = Math.round(Math.max(-610, Math.min(270, p.y - pan.y)))
    draw()
  }
  canvas.onlostpointercapture = () => {
    pan = null
    canvas.style.cursor = ''
  }
  canvas.onauxclick = e => { if (e.button === 1) e.preventDefault() }
}

map.decode().then(() => {
  resize()
  window.addEventListener('resize', resize)
  enableControls()
  connect()
  window.onpagehide = () => {
    clearTimeout(retry)
    clearTimeout(joinTimeout)
    socket.onclose = null
    socket.close()
  }
  window.onpageshow = e => { if (e.persisted) connect() }
})


