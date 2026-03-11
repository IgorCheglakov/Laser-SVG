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

/**
 * Determines the vertex type based on the previous and current SVG path commands.
 * Used to set correct vertexType ('straight', 'smooth', 'corner') for each point.
 * 
 * @param prevCommand - The type of the previous command (e.g., 'L', 'C', 'S', null)
 * @param currentCommand - The type of the current command (e.g., 'L', 'C', 'S', null)
 * @returns VertexType - 'straight', 'smooth', or 'corner'
 */
export function definePointType(prevCommand: string | null, currentCommand: string | null): VertexType {
  const straightCommands = ['L', 'H', 'V']
  const smoothCommands = ['S', 'T']
  const curveCommands = ['C', 'Q']
  
  // straight: both are straight lines or one of them is null
  if ((prevCommand === null || straightCommands.includes(prevCommand)) &&
      (currentCommand === null || straightCommands.includes(currentCommand))) {
    return 'straight'
  }
  
  // smooth: prev is curve/smooth, current is smooth
  if ((curveCommands.includes(prevCommand!) || smoothCommands.includes(prevCommand!)) &&
      smoothCommands.includes(currentCommand!)) {
    return 'smooth'
  }
  
  // corner: all other cases
  return 'corner'
}

/**
 * Finds the previous non-M/Z command in the rawCommands array.
 * Used to determine the previous command type for vertex type calculation.
 * M and Z commands do not create segments that affect vertex type.
 * 
 * @param rawCommands - Array of parsed path commands
 * @param currentIndex - Index of the current command
 * @returns string | null - The type of the previous command, or null if none exists
 */
export function prevNon_M_Z_command(rawCommands: PathCommand[], currentIndex: number): string | null {
  // Check if Z exists in the commands array
  const hasZ = rawCommands.some(cmd => cmd.type.toUpperCase() === 'Z')
  
  // If current index is 0 (first command)
  if (currentIndex === 0) {
    if (hasZ) {
      // Find the command before Z (for closed shapes)
      for (let i = rawCommands.length - 1; i >= 0; i--) {
        const cmdType = rawCommands[i].type.toUpperCase()
        if (cmdType !== 'M' && cmdType !== 'Z') {
          return rawCommands[i].type
        }
      }
    }
    return null // No previous for first point of open path
  }
  
  // Search backwards from currentIndex - 1
  for (let i = currentIndex - 1; i >= 0; i--) {
    const cmdType = rawCommands[i].type.toUpperCase()
    if (cmdType !== 'M' && cmdType !== 'Z') {
      return rawCommands[i].type
    }
  }
  
  return null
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

      // temporary storage for coordinates of the first control handle,
    // to prevent losing them during the iteration.
    let hasFirstCp: boolean = false;
    let firstCpX: number = 0;
    let firstCpY: number = 0;


  // Extract and process first M command before main loop
  const firstMIndex = rawCommands.findIndex(c => c.type.toUpperCase() === 'M')
  if (firstMIndex !== -1) {
    const mCmd = rawCommands[firstMIndex]
    const isRelative = mCmd.type === mCmd.type.toLowerCase()
    
    startX = isRelative ? x + mCmd.params[0] : mCmd.params[0]
    startY = isRelative ? y + mCmd.params[1] : mCmd.params[1]
    x = startX
    y = startY

    // Additional coordinates in M are treated as L commands
    for (let k = 2; k < mCmd.params.length; k += 2) {
      const lx = isRelative ? x + mCmd.params[k] : mCmd.params[k]
      const ly = isRelative ? y + mCmd.params[k + 1] : mCmd.params[k + 1]
      points.push({ x: lx, y: ly, vertexType: 'straight' as VertexType })
      x = lx
      y = ly
    }

    // Remove M from commands
    rawCommands.splice(firstMIndex, 1)
  }

  for (let i = 0; i < rawCommands.length; i++) {
    const rawCmd = rawCommands[i]
    const cmd = rawCmd.type
    const params = rawCmd.params
    const isRelative = cmd === cmd.toLowerCase()
    const upperCmd = cmd.toUpperCase()



    // Calculate vertexType for current command (except Z)
    let calculatedVertexType: VertexType = 'straight' as VertexType
    
    if (upperCmd !== 'Z') {
      const prevCmd = prevNon_M_Z_command(rawCommands, i)
      const prevUpper = prevCmd ? prevCmd.toUpperCase() : null
      calculatedVertexType = definePointType(prevUpper, upperCmd)
    }

    switch (upperCmd) {
      case 'L': {
        for (let j = 0; j < params.length; j += 2) {
          const newX = isRelative ? x + params[j] : params[j]
          const newY = isRelative ? y + params[j + 1] : params[j + 1]
          points.push({ x: newX, y: newY, vertexType: calculatedVertexType })
          x = newX
          y = newY
        }
        break
      }
      case 'H': {
        for (let j = 0; j < params.length; j++) {
          const newX = isRelative ? x + params[j] : params[j]
          points.push({ x: newX, y, vertexType: calculatedVertexType })
          x = newX
        }
        break
      }
      case 'V': {
        for (let j = 0; j < params.length; j++) {
          const newY = isRelative ? y + params[j] : params[j]
          points.push({ x, y: newY, vertexType: calculatedVertexType })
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
          else {
            // If we don't have points yet we preserve the coordinates to add them 
            // after the cycle.
            hasFirstCp = true;
            firstCpX = cp1x;
            firstCpY = cp1y;
          }

          const newPoint: Point = {
            x: endX,
            y: endY,
            vertexType: calculatedVertexType,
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
            vertexType: calculatedVertexType,
            prevControlHandle: { x: cp2x, y: cp2y },
          }
          points.push(newPoint)
          x = endX
          y = endY
        }
        break
      }
      case 'Q':
      case 'T': {
        // TODO: implement Q and T commands properly
        points.push({ x: startX, y: startY, vertexType: calculatedVertexType, isMoveTo: false })
        x = startX
        y = startY
        break
      }
      case 'Z': {
        if (points.length > 1) {
          const firstPoint = points[0]
          const lastPoint = points[points.length - 1]
          
          // fix lastPoint 
          // If first point has prevControlHandle, reflect it to last point's nextControlHandle

          if (firstPoint.prevControlHandle) {
            lastPoint.nextControlHandle = {
              x: firstPoint.prevControlHandle.x,
              y: firstPoint.prevControlHandle.y
            }
          }

          if (hasFirstCp){
            lastPoint.nextControlHandle = {
              x: firstCpX,
              y: firstCpY
            }

          }
          
          // // If last point has prevControlHandle, reflect it to first point's nextControlHandle
          // if (lastPoint.prevControlHandle) {
          //   firstPoint.nextControlHandle = {
          //     x: lastPoint.prevControlHandle.x,
          //     y: lastPoint.prevControlHandle.y
          //   }
          // }
        }
        
        x = startX
        y = startY
        isClosed = true
        break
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
