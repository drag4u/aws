'use strict'

const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const map = new Image()
const character = new Image()
map.src = 'map-concept.png'
character.src = 'hall.png'

const tile = 78
const camera = { x: 65, y: -255 }
let pan = null
let socket, retry, joinTimeout
let players = []
let you = null
let seq = 0
let status = 'Connecting…'

function connect() {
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
    players = world.players
    you = world.you
    status = ''
    draw()
  }
  ws.onclose = () => {
    if (socket !== ws) return
    clearTimeout(joinTimeout)
    players = []
    you = null
    seq = 0
    status = 'Disconnected · retrying…'
    draw()
    retry = setTimeout(connect, 3000)
  }
}

function walkTo(x, y) {
  if (!you || socket.readyState !== WebSocket.OPEN) return
  socket.send(JSON.stringify({ action: 'game', type: 'MOVE', x, y, seq: ++seq }))
}

function draw() {
  ctx.fillStyle = '#090e14'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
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

  const groups = new Map()
  for (const player of players) {
    const key = player.x + ',' + player.y
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(player)
  }
  for (const group of groups.values()) {
    const spacing = group.length > 1 ? 60 / (group.length - 1) : 0
    group.forEach((player, index) => {
      drawPlayer(player, (index - (group.length - 1) / 2) * spacing)
    })
  }
  ctx.restore()
  if (status) {
    ctx.fillStyle = '#090e14ed'
    ctx.fillRect(20, 20, 400, 50)
    ctx.fillStyle = '#f2e4c4'
    ctx.font = '22px monospace'
    ctx.fillText(status, 36, 52)
  }
}

function drawPlayer(player, offset) {
  const local = player.id === you
  ctx.save()
  ctx.translate((player.x + .5) * tile + offset, player.y * tile - 35)
  ctx.textAlign = 'center'
  ctx.font = 'bold 18px monospace'
  const label = local ? 'YOU' : player.id.slice(0, 4).toUpperCase()
  ctx.fillStyle = '#090e14e6'
  ctx.fillRect(-28, -29, 56, 23)
  ctx.fillStyle = local ? '#99e7be' : '#ffc552'
  ctx.fillText(label, 0, -11)
  ctx.beginPath()
  ctx.ellipse(0, 102, 24, 7, 0, 0, Math.PI * 2)
  ctx.strokeStyle = ctx.fillStyle
  ctx.lineWidth = 3
  ctx.stroke()

  // Clip the player silhouette from the original artwork.

  ctx.scale(108 / 138, 108 / 138)
  ctx.translate(-362, -704)
  ctx.beginPath()
  for (const [x, y] of [[335,839],[349,791],[332,781],[333,745],[347,736],
    [346,705],[377,705],[383,738],[390,768],[383,800],[389,839]]) ctx.lineTo(x, y)
  ctx.clip()
  ctx.drawImage(character, 0, 0)
  ctx.restore()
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

Promise.all([map.decode(), character.decode()]).then(() => {
  ctx.imageSmoothingEnabled = false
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


