import { useState, useRef, useEffect, useCallback } from 'react';
import type { JSX } from 'react';
import { Handle, Position, NodeResizer, type NodeProps, useReactFlow } from '@xyflow/react';
import { useMindMapStore, useUIStore } from '../state/stores.js';
import { TextEditingToolbar } from './TextEditingToolbar.js';
import type { NodeShape } from '../types/mindmap.js';

/**
 * Returns the {left, top} percentage positions for the four "corner" connection
 * handles, snapped to the actual visible boundary of each shape.
 */
function cornerPositions(shape: NodeShape) {
  if (shape === 'text') return null;
  if (shape === 'ellipse' || shape === 'circle') {
    // 45° points on the unit ellipse: centre ± r·cos(45°)
    const d = (50 * Math.SQRT2) / 2; // ≈ 35.36
    const lo = `${(50 - d).toFixed(2)}%`;
    const hi = `${(50 + d).toFixed(2)}%`;
    return { tl: { left: lo, top: lo }, tr: { left: hi, top: lo }, bl: { left: lo, top: hi }, br: { left: hi, top: hi } };
  }
  if (shape === 'diamond') {
    // Midpoints of the four diamond edges
    return { tl: { left: '25%', top: '25%' }, tr: { left: '75%', top: '25%' }, bl: { left: '25%', top: '75%' }, br: { left: '75%', top: '75%' } };
  }
  // rectangle — bounding-box corners
  return { tl: { left: '0%', top: '0%' }, tr: { left: '100%', top: '0%' }, bl: { left: '0%', top: '100%' }, br: { left: '100%', top: '100%' } };
}

/** Escape plain text for safe insertion as innerHTML. */
function htmlEscape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function EditableNode({ id, data, selected }: NodeProps): JSX.Element {
  const renameNode = useMindMapStore((s) => s.renameNode);
  const resizeNode = useMindMapStore((s) => s.resizeNode);
  const setEditingNodeId = useUIStore((s) => s.setEditingNodeId);
  const { setNodes } = useReactFlow();
  const shape: NodeShape = (data.shape as NodeShape | undefined) ?? 'rectangle';
  const textAlign = (data.textAlign as 'left' | 'center' | 'right' | undefined) ?? 'center';
  const color = data.color as string | undefined;
  const borderColor = data.borderColor as string | undefined;
  const textColor = data.textColor as string | undefined;
  const fontFamily = data.fontFamily as string | undefined;
  const fontWeight = data.fontWeight as 'normal' | 'bold' | undefined;
  const fontStyle = data.fontStyle as 'normal' | 'italic' | undefined;
  const [editing, setEditing] = useState(false);
  const contentEditableRef = useRef<HTMLDivElement>(null);
  const isText = shape === 'text';
  const corners = cornerPositions(shape);

  const commitEdit = useCallback(() => {
    const el = contentEditableRef.current;
    if (el) {
      const html = el.innerHTML;
      const rawText = el.textContent ?? '';
      const trimmed = isText ? rawText.replace(/\s+$/, '') : rawText.trim();
      if (trimmed) {
        renameNode(id, trimmed, html);
        setNodes((nds) =>
          nds.map((n) =>
            n.id === id ? { ...n, data: { ...n.data, label: trimmed, richLabel: html } } : n,
          ),
        );
      }
    }
    setEditing(false);
    setEditingNodeId(null);
  }, [id, renameNode, setNodes, isText, setEditingNodeId]);

  // Blur handler: don't commit if focus moved into the text-editing toolbar.
  const handleBlur = useCallback(
    (e: React.FocusEvent<HTMLDivElement>) => {
      const rt = e.relatedTarget as HTMLElement | null;
      if (rt?.closest('.text-editing-toolbar')) {
        return;
      }
      commitEdit();
    },
    [commitEdit],
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setEditing(true);
      setEditingNodeId(id);
      // Set innerHTML after React renders the contentEditable div.
      requestAnimationFrame(() => {
        const el = contentEditableRef.current;
        if (!el) return;
        el.innerHTML =
          (data.richLabel as string | undefined) ?? htmlEscape(String(data.label ?? ''));
        el.focus();
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(el);
        sel?.removeAllRanges();
        sel?.addRange(range);
      });
    },
    [data.label, data.richLabel, id, setEditingNodeId],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter') {
        if (isText && e.shiftKey) {
          // Insert a <br> line break in the contentEditable.
          e.preventDefault();
          document.execCommand('insertLineBreak');
        } else {
          e.preventDefault();
          commitEdit();
        }
      }
      if (e.key === 'Escape') {
        setEditing(false);
        setEditingNodeId(null);
      }
      e.stopPropagation();
    },
    [commitEdit, isText, setEditingNodeId],
  );

  // Ensure global editing flag is cleared if this node unmounts mid-edit.
  useEffect(() => {
    return () => {
      if (editing) setEditingNodeId(null);
    };
  }, []);

  // Minimum dimensions per shape
  const minWidth =
    shape === 'circle'
      ? 24
      : shape === 'ellipse'
        ? 30
        : shape === 'diamond'
          ? 48
          : shape === 'text'
            ? 20
            : 40;
  const minHeight =
    shape === 'circle'
      ? 24
      : shape === 'ellipse'
        ? 20
        : shape === 'diamond'
          ? 36
          : shape === 'text'
            ? 16
            : 20;

  return (
    <>
      {editing && (
        <TextEditingToolbar
          nodeId={id}
          fontSize={data.fontSize as number | undefined}
          fontFamily={fontFamily}
          containerRef={contentEditableRef}
          onInteractionDone={() => contentEditableRef.current?.focus()}
        />
      )}
      <NodeResizer
        isVisible={selected}
        minWidth={minWidth}
        minHeight={minHeight}
        keepAspectRatio={shape === 'circle'}
        onResizeEnd={(_event, params) => {
          resizeNode(id, params.width, params.height, { x: params.x, y: params.y });
        }}
      />
      {/* Mid-edge target handles */}
      <Handle id="top-t" type="target" position={Position.Top} />
      <Handle id="right-t" type="target" position={Position.Right} />
      <Handle id="bottom-t" type="target" position={Position.Bottom} />
      <Handle id="left-t" type="target" position={Position.Left} />
      {/* Mid-edge source handles */}
      <Handle id="top" type="source" position={Position.Top} />
      <Handle id="right" type="source" position={Position.Right} />
      <Handle id="bottom" type="source" position={Position.Bottom} />
      <Handle id="left" type="source" position={Position.Left} />
      <div
        className={`editable-node shape-${shape}${shape === 'text' ? ` align-${textAlign}` : ''}${selected ? ' selected' : ''}${editing ? ' nodrag' : ''}`}
        style={{
          ...(data.fontSize ? { fontSize: `${data.fontSize}px` } : {}),
          ...(fontFamily ? { fontFamily } : {}),
          ...(fontWeight ? { fontWeight } : {}),
          ...(fontStyle ? { fontStyle } : {}),
          ...(borderColor && shape !== 'text'
            ? { ['--node-border-color' as string]: borderColor, borderColor }
            : {}),
          ...(shape === 'text'
            ? { ...(textColor ? { color: textColor } : {}) }
            : {
                ...(color ? { background: color } : {}),
                ...(textColor ? { color: textColor } : {}),
              }),
        }}
        onDoubleClick={handleDoubleClick}
      >
        {editing ? (
          <div
            ref={contentEditableRef}
            className={`editable-node__editor${isText ? '' : ' editable-node__editor--centered'}`}
            contentEditable
            suppressContentEditableWarning
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
          />
        ) : (data.richLabel as string | undefined) ? (
          <span
            className="editable-node__label"
            dangerouslySetInnerHTML={{ __html: data.richLabel as string }}
          />
        ) : (
          <span className="editable-node__label">{String(data.label ?? '')}</span>
        )}
      </div>
      {/* Corner handles — after the shape div so they're above it in paint order */}
      {corners && (
        <>
          <Handle id="tl-t" type="target" position={Position.Top} className="handle-corner handle-corner-tl" style={{ left: corners.tl.left, top: corners.tl.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
          <Handle id="tr-t" type="target" position={Position.Top} className="handle-corner handle-corner-tr" style={{ left: corners.tr.left, top: corners.tr.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
          <Handle id="bl-t" type="target" position={Position.Bottom} className="handle-corner handle-corner-bl" style={{ left: corners.bl.left, top: corners.bl.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
          <Handle id="br-t" type="target" position={Position.Bottom} className="handle-corner handle-corner-br" style={{ left: corners.br.left, top: corners.br.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
          <Handle id="tl" type="source" position={Position.Top} className="handle-corner handle-corner-tl" style={{ left: corners.tl.left, top: corners.tl.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
          <Handle id="tr" type="source" position={Position.Top} className="handle-corner handle-corner-tr" style={{ left: corners.tr.left, top: corners.tr.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
          <Handle id="bl" type="source" position={Position.Bottom} className="handle-corner handle-corner-bl" style={{ left: corners.bl.left, top: corners.bl.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
          <Handle id="br" type="source" position={Position.Bottom} className="handle-corner handle-corner-br" style={{ left: corners.br.left, top: corners.br.top, bottom: 'auto', transform: 'translate(-50%, -50%)', zIndex: 1 }} />
        </>
      )}
    </>
  );
}
