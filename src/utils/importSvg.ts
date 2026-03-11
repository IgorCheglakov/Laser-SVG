/**
 * SVG Import Module
 * Imports SVG files as new documents using svgRenderer for parsing.
 */
import { parseSvg, type SVGParseResult } from '@/utils/svgRenderer'
import type { Point, PointElement, SVGElement } from '@/types-app/index'

function cropElementsToBounds(elements: SVGElement[], _targetWidth?: number, _targetHeight?: number): SVGElement[] {
  const pointElements = elements.filter((el): el is PointElement => el.type === 'point')
  
  if (pointElements.length === 0) return elements

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const el of pointElements) {
    for (const pt of el.points) {
      minX = Math.min(minX, pt.x)
      minY = Math.min(minY, pt.y)
      maxX = Math.max(maxX, pt.x)
      maxY = Math.max(maxY, pt.y)
      if (pt.prevControlHandle) {
        minX = Math.min(minX, pt.prevControlHandle.x)
        minY = Math.min(minY, pt.prevControlHandle.y)
        maxX = Math.max(maxX, pt.prevControlHandle.x)
        maxY = Math.max(maxY, pt.prevControlHandle.y)
      }
      if (pt.nextControlHandle) {
        minX = Math.min(minX, pt.nextControlHandle.x)
        minY = Math.min(minY, pt.nextControlHandle.y)
        maxX = Math.max(maxX, pt.nextControlHandle.x)
        maxY = Math.max(maxY, pt.nextControlHandle.y)
      }
    }
  }

  const offsetX = -minX
  const offsetY = -minY

  return elements.map((el): SVGElement => {
    if (el.type !== 'point') return el
    return {
      ...el,
      points: el.points.map((pt: Point) => ({
        ...pt,
        x: pt.x + offsetX,
        y: pt.y + offsetY,
        prevControlHandle: pt.prevControlHandle
          ? { x: pt.prevControlHandle.x + offsetX, y: pt.prevControlHandle.y + offsetY }
          : undefined,
        nextControlHandle: pt.nextControlHandle
          ? { x: pt.nextControlHandle.x + offsetX, y: pt.nextControlHandle.y + offsetY }
          : undefined,
      })),
    }
  })
}

function centerElements(
  elements: SVGElement[],
  centerX: number,
  centerY: number,
  _targetWidth?: number,
  _targetHeight?: number
): SVGElement[] {
  const pointElements = elements.filter((el): el is PointElement => el.type === 'point')
  
  if (pointElements.length === 0) return elements

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const el of pointElements) {
    for (const pt of el.points) {
      minX = Math.min(minX, pt.x)
      minY = Math.min(minY, pt.y)
      maxX = Math.max(maxX, pt.x)
      maxY = Math.max(maxY, pt.y)
    }
  }

  const contentWidth = maxX - minX
  const contentHeight = maxY - minY
  const offsetX = centerX - (minX + contentWidth / 2)
  const offsetY = centerY - (minY + contentHeight / 2)

  return elements.map((el): SVGElement => {
    if (el.type !== 'point') return el
    return {
      ...el,
      points: el.points.map((pt: Point) => ({
        ...pt,
        x: pt.x + offsetX,
        y: pt.y + offsetY,
        prevControlHandle: pt.prevControlHandle
          ? { x: pt.prevControlHandle.x + offsetX, y: pt.prevControlHandle.y + offsetY }
          : undefined,
        nextControlHandle: pt.nextControlHandle
          ? { x: pt.nextControlHandle.x + offsetX, y: pt.nextControlHandle.y + offsetY }
          : undefined,
      })),
    }
  })
}

/**
 * Import SVG content - main entry point
 */
export function importFromSVG(svgContent: string, _timestamp?: number): SVGElement[] {
  const parseResult: SVGParseResult = parseSvg(svgContent)
  return parseResult.elements as SVGElement[]
}

export { cropElementsToBounds, centerElements }
