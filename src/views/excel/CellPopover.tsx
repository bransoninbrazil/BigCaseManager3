import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isImeKey } from "../../vendor/inline-edit";

export interface PopRect {
	top: number;
	bottom: number;
	left: number;
}

export interface RootBox {
	top: number;
	left: number;
	height: number;
	scrollTop: number;
	scrollLeft: number;
	/** 根的 clientWidth；缺省则不做水平夹取（旧调用保持原样）。 */
	width?: number;
}

export interface PopPlace {
	top: number;
	left: number;
	maxHeight: number;
	flipped: boolean;
}

export const POP_GAP = 2;
/** 水平夹取时离根左右边的最小留白。 */
export const POP_PAD = 8;

/** left = clamp(pad, desired, width − popWidth − pad)；弹层比根还宽时贴左 pad。 */
export function clampLeft(desired: number, width: number, popWidth: number): number {
	const max = width - popWidth - POP_PAD;
	if (max < POP_PAD) return POP_PAD;
	return Math.min(Math.max(desired, POP_PAD), max);
}


export function placePopover(anchor: PopRect, root: RootBox, popHeight: number, popWidth = 0): PopPlace {
	const below = anchor.bottom - root.top + POP_GAP;
	const spaceBelow = root.height - (anchor.bottom - root.top) - POP_GAP;
	const spaceAbove = anchor.top - root.top - POP_GAP;
	const desired = anchor.left - root.left;
	const left = (root.width === undefined ? desired : clampLeft(desired, root.width, popWidth)) + root.scrollLeft;

	if (popHeight <= spaceBelow) {
		return { top: below + root.scrollTop, left, maxHeight: Math.max(0, spaceBelow), flipped: false };
	}
	if (popHeight <= spaceAbove) {
		return {
			top: anchor.top - root.top - POP_GAP - popHeight + root.scrollTop,
			left,
			maxHeight: Math.max(0, spaceAbove),
			flipped: true,
		};
	}
	if (spaceAbove > spaceBelow) {
		return { top: root.scrollTop, left, maxHeight: Math.max(0, spaceAbove), flipped: true };
	}
	return { top: below + root.scrollTop, left, maxHeight: Math.max(0, spaceBelow), flipped: false };
}

export interface CellPopoverProps {
	root: HTMLElement | null;
	anchor: HTMLElement | null;
	label: string;
	onClose(): void;
	children: ReactNode;
}

export function CellPopover(p: CellPopoverProps): ReactElement | null {
	const popRef = useRef<HTMLDivElement | null>(null);
	const [place, setPlace] = useState<PopPlace | null>(null);

	useLayoutEffect(() => {
		if (!p.root || !p.anchor) return;
		const a = p.anchor.getBoundingClientRect();
		const r = p.root.getBoundingClientRect();
		const next = placePopover(
			{ top: a.top, bottom: a.bottom, left: a.left },
			{
				top: r.top,
				left: r.left,
				height: r.height,
				scrollTop: p.root.scrollTop,
				scrollLeft: p.root.scrollLeft,
				width: p.root.clientWidth,
			},
			popRef.current?.offsetHeight ?? 0,
			popRef.current?.offsetWidth ?? 0,
		);
		setPlace(next);
	}, [p.anchor, p.root]);

	useEffect(() => {
		const onDown = (e: MouseEvent) => {
			const target = e.target as Node | null;
			if (!target) return;
			if (popRef.current && popRef.current.contains(target)) return;
			if (p.anchor && p.anchor.contains(target)) return;
			p.onClose();
		};
		document.addEventListener("mousedown", onDown, true);
		return () => {
			document.removeEventListener("mousedown", onDown, true);
		};
	}, [p.anchor, p.onClose]);

	if (!p.root || !p.anchor) return null;

	return createPortal(
		<div
			ref={popRef}
			className="bcm2-xl-pop"
			role="dialog"
			aria-label={p.label}
			data-flipped={place?.flipped ? "true" : undefined}
			style={{
				position: "absolute",
				top: place?.top ?? 0,
				left: place?.left ?? 0,
				maxHeight: place ? place.maxHeight : undefined,
				overflowY: "auto",
				visibility: place ? undefined : "hidden",
			}}
			onKeyDown={(e) => {
				if (!isImeKey(e) && e.key === "Escape") {
					e.preventDefault();
					e.stopPropagation();
					p.onClose();
				}
			}}
		>
			{p.children}
		</div>,
		p.root,
	);
}
