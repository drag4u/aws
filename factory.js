'use strict'

const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const map = new Image()
const character = new Image()
map.src = 'map-concept.png'
character.src = 'hall.png'

const tile = 78
const camera = { x: 65, y: -255 }
const player = { x: 4, y: 8 }
let route = []
let pan = null
let timer

// Walkable floor, excluding the machines, crate, scrap pile and barrels.
function walkable(x, y) {
  if (x === 9 && y >= 3 && y <= 7) return true
  if (x >= 3 && x <= 6 && y >= 7 && y <= 9) return true
  if (y === 8) return x >= 7 && x <= 17
  if (y === 7) return x >= 12 && x <= 15
  if (y === 9) return x === 14 || x === 15
  return y === 10 && x >= 12 && x <= 15
}

function walkTo(x, y) {
  if (!walkable(x, y)) return
  const queue = [{ ...player, path: [] }]
  const seen = new Set([player.x + ',' + player.y])
  for (const node of queue) {
    if (node.x === x && node.y === y) {
      route = node.path
      if (!timer) step()
      else draw()
      return
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: node.x + dx, y: node.y + dy }
      const key = next.x + ',' + next.y
      if (!walkable(next.x, next.y) || seen.has(key)) continue
      seen.add(key)
      queue.push({ ...next, path: [...node.path, next] })
    }
  }
}

function step() {
  timer = null
  if (!route.length) return
  Object.assign(player, route.shift())
  draw()
  timer = setTimeout(step, 125)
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

  ctx.fillStyle = '#99e7be'
  for (const p of route) {
    ctx.beginPath()
    ctx.arc((p.x + .5) * tile, (p.y + .5) * tile, 5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Clip the player silhouette from the original artwork.
  ctx.translate((player.x + .5) * tile, player.y * tile - 35)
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
  draw()
  enableControls()
})

