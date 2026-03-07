/**
 * SVG Renderer Module
 * Uses svg-parser to parse SVG code into AST and converts to PointElement.
 */
import { parse, type ElementNode } from 'svg-parser'
import type { PointElement, Point } from '@/types-app/index'
import type { VertexType } from '@/types-app/point'
import { generateId } from '@/utils/id'
import { COLOR_PALETTE } from '@constants/index'

const STANDARD_STROKE_WIDTH = 0.25

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null
}

function colorToPalette(inputColor: string): string {
  const rgb = hexToRgb(inputColor)
  if (!rgb) return '#000000'

  let minDistance = Infinity
  let closestColor = '#000000'

  for (const paletteColor of COLOR_PALETTE) {
    const paletteRgb = hexToRgb(paletteColor.color)
    if (!paletteRgb) continue

    const distance = Math.sqrt(
      Math.pow(rgb.r - paletteRgb.r, 2) +
        Math.pow(rgb.g - paletteRgb.g, 2) +
        Math.pow(rgb.b - paletteRgb.b, 2)
    )

    if (distance < minDistance) {
      minDistance = distance
      closestColor = paletteColor.color
    }
  }
  return closestColor
}

function parseNumber(value: string | number | undefined, defaultValue: number): number {
  if (value === undefined || value === '') return defaultValue
  const num = typeof value === 'string' ? parseFloat(value) : value
  return isNaN(num) ? defaultValue : num
}

function parsePointsAttribute(pointsStr: string): Point[] {
  const points: Point[] = []
  const nums = pointsStr.trim().split(/[\s,]+/).map(Number)
  for (let i = 0; i < nums.length; i += 2) {
    if (!isNaN(nums[i]) && !isNaN(nums[i + 1])) {
      points.push({ x: nums[i], y: nums[i + 1], vertexType: 'straight' as VertexType })
    }
  }
  return points
}

function convertLineToPoints(x1: number, y1: number, x2: number, y2: number): Point[] {
  return [
    { x: x1, y: y1, vertexType: 'straight' as VertexType },
    { x: x2, y: y2, vertexType: 'straight' as VertexType },
  ]
}

function convertRectToPoints(x: number, y: number, width: number, height: number): Point[] {
  return [
    { x, y, vertexType: 'straight' as VertexType },
    { x: x + width, y, vertexType: 'straight' as VertexType },
    { x: x + width, y: y + height, vertexType: 'straight' as VertexType },
    { x, y: y + height, vertexType: 'straight' as VertexType },
  ]
}

function convertCircleToPoints(cx: number, cy: number, r: number): Point[] {
  const k = 0.5522847498 * r
  const points: Point[] = [
    { x: cx, y: cy - r, vertexType: 'smooth' as VertexType },
    { x: cx + r, y: cy, vertexType: 'smooth' as VertexType },
    { x: cx, y: cy + r, vertexType: 'smooth' as VertexType },
    { x: cx - r, y: cy, vertexType: 'smooth' as VertexType },
  ]
  points[0].prevControlHandle = { x: cx - k, y: cy - r }
  points[0].nextControlHandle = { x: cx + k, y: cy - r }
  points[1].prevControlHandle = { x: cx + r, y: cy - k }
  points[1].nextControlHandle = { x: cx + r, y: cy + k }
  points[2].prevControlHandle = { x: cx + k, y: cy + r }
  points[2].nextControlHandle = { x: cx - k, y: cy + r }
  points[3].prevControlHandle = { x: cx - r, y: cy + k }
  points[3].nextControlHandle = { x: cx - r, y: cy - k }
  return points
}

function convertEllipseToPoints(cx: number, cy: number, rx: number, ry: number): Point[] {
  const kx = 0.5522847498 * rx
  const ky = 0.5522847498 * ry
  const points: Point[] = [
    { x: cx, y: cy - ry, vertexType: 'smooth' as VertexType },
    { x: cx + rx, y: cy, vertexType: 'smooth' as VertexType },
    { x: cx, y: cy + ry, vertexType: 'smooth' as VertexType },
    { x: cx - rx, y: cy, vertexType: 'smooth' as VertexType },
  ]
  points[0].prevControlHandle = { x: cx - kx, y: cy - ry }
  points[0].nextControlHandle = { x: cx + kx, y: cy - ry }
  points[1].prevControlHandle = { x: cx + rx, y: cy - ky }
  points[1].nextControlHandle = { x: cx + rx, y: cy + ky }
  points[2].prevControlHandle = { x: cx + kx, y: cy + ry }
  points[2].nextControlHandle = { x: cx - kx, y: cy + ry }
  points[3].prevControlHandle = { x: cx - rx, y: cy + ky }
  points[3].nextControlHandle = { x: cx - rx, y: cy - ky }
  return points
}

interface PathCommand {
  type: string
  params: number[]
}

function parsePathD(d: string): PathCommand[] {
  const commands: PathCommand[] = []
  // Fixed regex - includes all SVG path commands
  const regex = /([MmLlHhVvCcSsQqTtAaZz])|(-?\d*\.?\d+(?:[eE][+-]?\d+)?)/g
  let currentCommand = ''
  const params: number[] = []
  let match: RegExpExecArray | null

  while ((match = regex.exec(d)) !== null) {
    if (match[1]) {
      // Save previous command if it has params or is a standalone command
      if (currentCommand) {
        commands.push({ type: currentCommand, params: [...params] })
      }
      currentCommand = match[1]
      params.length = 0
    } else if (match[2]) {
      params.push(parseFloat(match[2]))
    }
  }

  // Don't forget the last command
  if (currentCommand) {
    commands.push({ type: currentCommand, params: [...params] })
  }

  return commands
}

function convertPathToPoints(d: string): { points: Point[]; isClosed: boolean } {
  const rawCommands = parsePathD(d)
  
  const points: Point[] = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let isClosed = false

  for (let i = 0; i < rawCommands.length; i++) {
    const rawCmd = rawCommands[i]
    const cmd = rawCmd.type
    const params = rawCmd.params
    const isRelative = cmd === cmd.toLowerCase()
    const upperCmd = cmd.toUpperCase()

    switch (upperCmd) {
      case 'M': {
        const newX = isRelative ? x + params[0] : params[0]
        const newY = isRelative ? y + params[1] : params[1]
        points.push({ x: newX, y: newY, vertexType: 'straight' as VertexType, isMoveTo: true })
        x = newX
        y = newY
        startX = x
        startY = y

        for (let j = 2; j < params.length; j += 2) {
          const lx = isRelative ? x + params[j] : params[j]
          const ly = isRelative ? y + params[j + 1] : params[j + 1]
          points.push({ x: lx, y: ly, vertexType: 'straight' as VertexType })
          x = lx
          y = ly
        }
        break
      }
      case 'L': {
        for (let j = 0; j < params.length; j += 2) {
          const newX = isRelative ? x + params[j] : params[j]
          const newY = isRelative ? y + params[j + 1] : params[j + 1]
          points.push({ x: newX, y: newY, vertexType: 'straight' as VertexType })
          x = newX
          y = newY
        }
        break
      }
      case 'H': {
        for (let j = 0; j < params.length; j++) {
          const newX = isRelative ? x + params[j] : params[j]
          points.push({ x: newX, y, vertexType: 'straight' as VertexType })
          x = newX
        }
        break
      }
      case 'V': {
        for (let j = 0; j < params.length; j++) {
          const newY = isRelative ? y + params[j] : params[j]
          points.push({ x, y: newY, vertexType: 'straight' as VertexType })
          y = newY
        }
        break
      }
      case 'C': {
        for (let j = 0; j < params.length; j += 6) {
          const cp1x = isRelative ? x + params[j] : params[j]
          const cp1y = isRelative ? y + params[j + 1] : params[j + 1]
          const cp2x = isRelative ? x + params[j + 2] : params[j + 2]
          const cp2y = isRelative ? y + params[j + 3] : params[j + 3]
          const endX = isRelative ? x + params[j + 4] : params[j + 4]
          const endY = isRelative ? y + params[j + 5] : params[j + 5]

          const lastPoint = points[points.length - 1]
          if (lastPoint) {
            lastPoint.nextControlHandle = { x: cp1x, y: cp1y }
          }

          const newPoint: Point = {
            x: endX,
            y: endY,
            vertexType: 'smooth' as VertexType,
            prevControlHandle: { x: cp2x, y: cp2y },
          }
          points.push(newPoint)
          x = endX
          y = endY
        }
        break
      }
      case 'S': {
        for (let j = 0; j < params.length; j += 4) {
          const cp2x = isRelative ? x + params[j] : params[j]
          const cp2y = isRelative ? y + params[j + 1] : params[j + 1]
          const endX = isRelative ? x + params[j + 2] : params[j + 2]
          const endY = isRelative ? y + params[j + 3] : params[j + 3]

          const lastPoint = points[points.length - 1]
          let cp1x = x
          let cp1y = y

          if (lastPoint && lastPoint.prevControlHandle) {
            cp1x = x + (x - lastPoint.prevControlHandle.x)
            cp1y = y + (y - lastPoint.prevControlHandle.y)
          }

          if (lastPoint) {
            lastPoint.nextControlHandle = { x: cp1x, y: cp1y }
          }

          const newPoint: Point = {
            x: endX,
            y: endY,
            vertexType: 'smooth' as VertexType,
            prevControlHandle: { x: cp2x, y: cp2y },
          }
          points.push(newPoint)
          x = endX
          y = endY
        }
        break
      }
      case 'Q': {
        for (let j = 0; j < params.length; j += 4) {
          const cpx = isRelative ? x + params[j] : params[j]
          const cpy = isRelative ? y + params[j + 1] : params[j + 1]
          const endX = isRelative ? x + params[j + 2] : params[j + 2]
          const endY = isRelative ? y + params[j + 3] : params[j + 3]

          const lastPoint = points[points.length - 1]

          const cp1x = x + (2 / 3) * (cpx - x)
          const cp1y = y + (2 / 3) * (cpy - y)
          const cp2x = endX + (2 / 3) * (cpx - endX)
          const cp2y = endY + (2 / 3) * (cpy - endY)

          if (lastPoint) {
            lastPoint.nextControlHandle = { x: cp1x, y: cp1y }
          }

          const newPoint: Point = {
            x: endX,
            y: endY,
            vertexType: 'smooth' as VertexType,
            prevControlHandle: { x: cp2x, y: cp2y },
          }
          points.push(newPoint)
          x = endX
          y = endY
        }
        break
      }
      case 'T': {
        for (let j = 0; j < params.length; j += 2) {
          const endX = isRelative ? x + params[j] : params[j]
          const endY = isRelative ? y + params[j + 1] : params[j + 1]

          const lastPoint = points[points.length - 1]
          let cpx = x
          let cpy = y

          if (lastPoint && lastPoint.prevControlHandle) {
            cpx = x + (x - lastPoint.prevControlHandle.x)
            cpy = y + (y - lastPoint.prevControlHandle.y)
          }

          const cp1x = x + (2 / 3) * (cpx - x)
          const cp1y = y + (2 / 3) * (cpy - y)
          const cp2x = endX + (2 / 3) * (cpx - endX)
          const cp2y = endY + (2 / 3) * (cpy - endY)

          if (lastPoint) {
            lastPoint.nextControlHandle = { x: cp1x, y: cp1y }
          }

          const newPoint: Point = {
            x: endX,
            y: endY,
            vertexType: 'smooth' as VertexType,
            prevControlHandle: { x: cp2x, y: cp2y },
          }
          points.push(newPoint)
          x = endX
          y = endY
        }
        break
      }
      case 'Z': {
        x = startX
        y = startY
        isClosed = true
        break
      }
    }
  }

  if (isClosed && points.length > 2) {
    const firstPoint = points[0]
    const lastPoint = points[points.length - 1]
    if (lastPoint && firstPoint.x === lastPoint.x && firstPoint.y === lastPoint.y) {
      const prevHandle = lastPoint.prevControlHandle
      points.pop()
      if (prevHandle) {
        firstPoint.prevControlHandle = prevHandle
      }
    }
  }

  return { points, isClosed }
}

function svgElementToPointElement(
  element: ElementNode,
  index: number
): PointElement | null {
  const props = element.properties || {}
  const name = (element.tagName || `Element ${index + 1}`) as string
  const stroke = colorToPalette((props.stroke as string) || '#000000')
  const strokeWidth = parseNumber(props['stroke-width'] as string | number, STANDARD_STROKE_WIDTH)

  let points: Point[] = []
  let isClosedShape = false

  switch (element.tagName) {
    case 'line': {
      const x1 = parseNumber(props.x1 as string | number, 0)
      const y1 = parseNumber(props.y1 as string | number, 0)
      const x2 = parseNumber(props.x2 as string | number, 0)
      const y2 = parseNumber(props.y2 as string | number, 0)
      points = convertLineToPoints(x1, y1, x2, y2)
      isClosedShape = false
      break
    }
    case 'rect': {
      const x = parseNumber(props.x as string | number, 0)
      const y = parseNumber(props.y as string | number, 0)
      const width = parseNumber(props.width as string | number, 0)
      const height = parseNumber(props.height as string | number, 0)
      points = convertRectToPoints(x, y, width, height)
      isClosedShape = true
      break
    }
    case 'circle': {
      const cx = parseNumber(props.cx as string | number, 0)
      const cy = parseNumber(props.cy as string | number, 0)
      const r = parseNumber(props.r as string | number, 0)
      points = convertCircleToPoints(cx, cy, r)
      isClosedShape = true
      break
    }
    case 'ellipse': {
      const cx = parseNumber(props.cx as string | number, 0)
      const cy = parseNumber(props.cy as string | number, 0)
      const rx = parseNumber(props.rx as string | number, 0)
      const ry = parseNumber(props.ry as string | number, 0)
      points = convertEllipseToPoints(cx, cy, rx, ry)
      isClosedShape = true
      break
    }
    case 'polyline': {
      const pointsStr = props.points as string || ''
      points = parsePointsAttribute(pointsStr)
      isClosedShape = false
      break
    }
    case 'polygon': {
      const pointsStr = props.points as string || ''
      points = parsePointsAttribute(pointsStr)
      isClosedShape = true
      break
    }
    case 'path': {
      const d = props.d as string || ''
      const result = convertPathToPoints(d)
      points = result.points
      isClosedShape = result.isClosed
      break
    }
    default:
      return null
  }

  if (points.length === 0) return null

  return {
    id: generateId(),
    type: 'point',
    name,
    visible: props.display !== 'none',
    locked: false,
    points,
    stroke,
    strokeWidth,
    isClosedShape,
  }
}

function findAllElements(node: unknown): ElementNode[] {
  const elements: ElementNode[] = []

  function traverse(n: unknown): void {
    if (n && typeof n === 'object') {
      const nObj = n as { type?: string; children?: unknown[]; tagName?: string }
      if (nObj.type === 'element' && nObj.tagName) {
        elements.push(n as ElementNode)
      }
      if (nObj.children) {
        for (const child of nObj.children) {
          traverse(child)
        }
      }
    }
  }

  traverse(node)
  return elements
}

export interface SVGParseResult {
  elements: PointElement[]
  viewBox?: { x: number; y: number; width: number; height: number }
  width?: number
  height?: number
}

/**
 * Parse SVG code and convert to PointElement array using svg-parser AST
 */
export function parseSvg(svgCode: string): SVGParseResult {
  const ast = parse(svgCode)

  if (!ast || ast.type !== 'root') {
    return { elements: [] }
  }

  const svgElements = findAllElements(ast)

  const elements: PointElement[] = []
  for (let i = 0; i < svgElements.length; i++) {
    const el = svgElements[i]
    if (el.type === 'element' && el.tagName) {
      const pointEl = svgElementToPointElement(el, i)
      if (pointEl) {
        elements.push(pointEl)
      }
    }
  }

  let viewBox: { x: number; y: number; width: number; height: number } | undefined
  let width: number | undefined
  let height: number | undefined

  const svgElement = svgElements.find(e => e.tagName === 'svg')
  if (svgElement && svgElement.properties) {
    const props = svgElement.properties as Record<string, string | number>

    const viewBoxAttr = props.viewBox as string
    if (viewBoxAttr) {
      const values = viewBoxAttr.split(/[\s,]+/).map(Number)
      if (values.length === 4 && !values.some(isNaN)) {
        viewBox = { x: values[0], y: values[1], width: values[2], height: values[3] }
      }
    }

    if (props.width) {
      width = parseNumber(props.width as string | number, 0)
    }
    if (props.height) {
      height = parseNumber(props.height as string | number, 0)
    }
  }

  return { elements, viewBox, width, height }
}
