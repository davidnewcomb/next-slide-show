'use client'

import { useEffect, useLayoutEffect, useState, useCallback, useRef } from 'react'
import {
	BROWSER_IMAGE_DIR, PAUSE,
	SS_PAUSE,
	SS_BACK, SS_FORWARD,
	SS_ROTATE_180, SS_ROTATE_P90, SS_ROTATE_N90,
	SS_WIDTH_SMALLER, SS_WIDTH_BIGGER, SS_WIDTH_MAX,
	SS_FAV, SS_SWITCH_TO_FAVS,
	SS_CFG_LOAD, SS_CFG_SAVE,
	SS_CONTROL_PANEL, SS_CONTROL_PANEL_STYLE,
	SS_BACK_CURSOR,
	SS_FORWARD_CURSOR,
	SS_CFG_DUP,
	SS_CFG_AUTO_SAVE,
	SS_VIDEO_RESTART, SS_VIDEO_BACK, SS_VIDEO_PLAY_PAUSE,
	SS_VIDEO_FORWARD, SS_VIDEO_MUTE, SS_VIDEO_LOOP,
	VIDEO_SEEK_SECONDS,
	isVideo
} from './cfg'
import ControlPanel from './ControlPanel'
import Status from './Status'
import ProgressBar from './ProgressBar'
import SavePage from './SavePage'
import LoadPage from './LoadPage'
import { updateCfgFile } from './server'

const PAUSED_FOREVER = 0

// Putting a viewport back, and taking over the listener that records one, both
// have to happen before the browser paints: after a slide change the page is
// briefly in the previous slide's position, and a scroll event dispatched in
// that gap would be recorded against the wrong slide. There is nothing to lay
// out while rendering on the server.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

const doRotation = (currentDegs, addRotation) => {
	let s = currentDegs + addRotation
	if (s >= 360) {
		return s - 360
	}
	if (s < 0) {
		return s + 360
	}
	return s
}

const styleToClass = (s) => {
	return s ? 'none' : 'responsive'
}

// Nothing to be done about a video the browser will not let play - the slide is
// still shown, it just sits on its first frame until the viewer presses play.
const playMedia = (el) => {
	const p = el.play()
	if (p && p.catch) {
		p.catch(() => { })
	}
}

// The size the file is in, which the rotated bounding box is worked out from.
// A picture reports nothing until its bytes are in, and a video nothing until
// its metadata is - in both cases the element goes on reporting the size of the
// one before it, which would put the previous slide's shape under this slide's
// name.
const naturalSizeOf = (el) => {
	if (!el) {
		return null
	}
	if (el.tagName === 'VIDEO') {
		return el.videoWidth ? { w: el.videoWidth, h: el.videoHeight } : null
	}
	return (el.complete && el.naturalWidth) ? { w: el.naturalWidth, h: el.naturalHeight } : null
}

// How far the pointer may wander before it is taken for a drag of the picture
// rather than a click on it.
const DRAG_SLOP = 4

// Smallest zoom we will go down to. The browser will happily draw a picture
// at 0% or mirror it at a negative width, and neither is a view of it.
const MIN_WIDTH_PERCENT = 10

// The box a `w` x `h` picture fills once it has been turned `deg` degrees
// about its centre. The control panel only turns by right angles, so those
// are kept exact instead of going through the trigonometry.
const rotatedBox = (w, h, deg) => {
	const d = ((deg % 360) + 360) % 360
	if (d === 0 || d === 180) {
		return { w, h }
	}
	if (d === 90 || d === 270) {
		return { w: h, h: w }
	}
	const rad = d * Math.PI / 180
	const c = Math.abs(Math.cos(rad))
	const s = Math.abs(Math.sin(rad))
	return { w: (w * c) + (h * s), h: (w * s) + (h * c) }
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

const cloneImageStateListItem = (li) => {
	const o = { ...li }
	o.cfg = { ...li.cfg }
	o.cfg.scroll = { ...li.cfg.scroll }
	return o
}

const cloneImageState = (is) => {
	if (!is) {
		return is
	}
	const o = { ...is }
	o.cfg = { ...is.cfg }
	o.admin = { ...is.admin }
	o.list = is.list.map(i => cloneImageStateListItem(i))
	return o
}

export default function Slideshow() {

	const [currentIndex, setCurrentIndex] = useState(0)
	const [timeoutValue, setTimeoutValue] = useState(PAUSE)
	const [controlPanelStyle, setControlPanelStyle] = useState(false)
	const [showFavourites, setShowFavourites] = useState(false)
	const [showControlPanel, setShowControlPanel] = useState(true)
	const [imageState, setImageState] = useState(null)
	const [loadCfg, setLoadCfg] = useState(false)
	const [saveCfg, setSaveCfg] = useState(false)
	const [autoSave, setAutoSave] = useState(false)
	const [dirty, setDirty] = useState(false)
	const [saveError, setSaveError] = useState(null)

	// The picture's own pixel size, which the rotated bounding box is worked out
	// from. `key` records which src was measured, so the stage is only trusted
	// once the picture on screen is the one the measurement came from.
	const [natural, setNatural] = useState(null)
	const mediaRef = useRef(null)
	const stageRef = useRef(null)

	// How the video on screen is set. None of this is written to the
	// configuration file: it is how the viewer is watching this sitting, not
	// how the slide is to be shown.
	const [videoPlaying, setVideoPlaying] = useState(false)
	const [videoMuted, setVideoMuted] = useState(true)
	const [videoLoop, setVideoLoop] = useState(false)

	// Where to put the viewport back to, taken when the slide changes so that
	// the user scrolling around afterwards cannot drag the view back.
	const wantScroll = useRef({ t: 0, l: 0 })

	// Where on the picture a click landed, as a fraction of the stage, waiting
	// for the stage to take the size that click asked for so that the point can
	// be brought to the middle of the viewport at the new size.
	const pendingFocus = useRef(null)

	// The drag that is panning the picture, and whether the click that ends it
	// should be swallowed - a drag finishes with a click event, which would
	// otherwise read as a click on the picture and switch display mode.
	const drag = useRef(null)
	const swallowClick = useRef(false)

	// The settings the stage is currently built from. They are only taken from
	// the slide on screen once that slide's picture has been measured, so a
	// slide change leaves the page the size it was until there is something to
	// re-size it to.
	const shown = useRef(null)

	// Every change to imageState bumps changeSeq. A save remembers the seq it
	// wrote, so a change made while the write was in flight stays dirty.
	const changeSeq = useRef(0)

	// The slide on screen, and the address the browser loads it from. Worked
	// out here rather than at render time because the hooks that measure the
	// picture and put its viewport back key off that address.
	const current = imageState ? imageState.list[currentIndex] : null
	const isVideoSlide = isVideo(current?.src)
	const imgSrc = !current
		? null
		: current.src.startsWith('http')
			? current.src
			: BROWSER_IMAGE_DIR + current.src + '?dir=' + encodeURI(imageState.cfg.dir)

	const markChanged = useCallback(() => {
		changeSeq.current += 1
		setDirty(true)
	}, [])

	const saveNow = useCallback((is) => {
		const filename = is?.admin?.filename
		if (!filename) {
			setSaveError('no filename - use the save page')
			return
		}
		const seq = changeSeq.current
		updateCfgFile(filename, is).then(() => {
			if (changeSeq.current === seq) {
				setDirty(false)
			}
			setSaveError(null)
		}).catch((e) => {
			setSaveError('save failed: ' + e.message)
		})
	}, [])

	// Called immediately before moving to another slide.
	const autoSaveBeforeTransition = useCallback(() => {
		if (autoSave && dirty) {
			saveNow(imageState)
		}
	}, [autoSave, dirty, imageState, saveNow])

	const nextFavIdx = useCallback((idx, stuff) => {
		let nextId = idx + 1
		if (nextId > stuff.length) {
			nextId = 0
		}
		for (let i = nextId; i < stuff.length; ++i) {
			if (!showFavourites || stuff[i].fav) {
				return i
			}
		}
		for (let i = 0; i < stuff.length; ++i) {
			if (!showFavourites || stuff[i].fav) {
				return i
			}
		}

		console.log('No next id!!!')
		return 0
	}, [showFavourites])

	const prevFavIdx = useCallback((idx, stuff) => {
		let prevId = idx - 1
		if (prevId === -1) {
			prevId = stuff.length - 1
		}
		for (let i = prevId; i > -1; --i) {
			if (!showFavourites || stuff[i].fav) {
				return i
			}
		}
		for (let i = stuff.length - 1; i > -1; --i) {
			if (!showFavourites || stuff[i].fav) {
				return i
			}
		}

		console.log('No prev id!!!')
		return 0
	}, [showFavourites])

	const nextSlide = useCallback(() => {
		if (!imageState) {
			return
		}
		autoSaveBeforeTransition()
		const nId = nextFavIdx(currentIndex, imageState.list)
		setCurrentIndex(nId)
	}, [currentIndex, imageState, nextFavIdx, autoSaveBeforeTransition])

	const prevSlide = useCallback(() => {
		if (!imageState) {
			return
		}
		autoSaveBeforeTransition()
		const nId = prevFavIdx(currentIndex, imageState.list)
		setCurrentIndex(nId)
	}, [currentIndex, imageState, prevFavIdx, autoSaveBeforeTransition])

	const rotation = useCallback((deg) => {
		if (!imageState) {
			return
		}
		const is = cloneImageState(imageState)
		is.list[currentIndex].cfg.rotate = doRotation(is.list[currentIndex].cfg.rotate, deg)
		setImageState(is)
		markChanged()
	}, [currentIndex, imageState, markChanged])

	const width = useCallback((w) => {
		if (!imageState) {
			return
		}
		const is = cloneImageState(imageState)
		const newWidth = w === null
			? 100
			: Math.max(MIN_WIDTH_PERCENT, is.list[currentIndex].cfg.widthPercent + w)
		is.list[currentIndex].cfg.widthPercent = newWidth
		setImageState(is)
		markChanged()
	}, [currentIndex, imageState, markChanged])

	const toggleFavourite = useCallback(() => {
		if (!imageState) {
			return
		}
		const is = cloneImageState(imageState)
		is.list[currentIndex].fav = !is.list[currentIndex].fav
		setImageState(is)
		markChanged()
	}, [currentIndex, imageState, markChanged])

	const duplicate = useCallback(() => {
		if (!imageState) {
			return
		}
		const is = cloneImageState(imageState)
		is.list.splice(currentIndex, 0, is.list[currentIndex])
		setImageState(is)
		setCurrentIndex(currentIndex + 1)
		markChanged()
	}, [currentIndex, imageState, markChanged])

	// The video buttons, which are only answered while a video is on screen.
	// Returns whether the key was one of them, so that the keys which mean
	// something on every slide are left alone.
	const handleVideoKey = useCallback((key) => {
		const v = isVideoSlide ? mediaRef.current : null
		switch (key) {
			case SS_VIDEO_PLAY_PAUSE:
				if (v) {
					if (v.paused) {
						playMedia(v)
					} else {
						v.pause()
					}
				}
				return true
			case SS_VIDEO_RESTART:
				if (v) {
					v.currentTime = 0
					playMedia(v)
				}
				return true
			case SS_VIDEO_BACK:
				if (v) {
					v.currentTime = Math.max(0, v.currentTime - VIDEO_SEEK_SECONDS)
				}
				return true
			case SS_VIDEO_FORWARD:
				if (v) {
					// Seeking past the end would end the video, and so move the
					// slideshow on, which is not what a nudge forwards means.
					const end = isFinite(v.duration) ? v.duration : v.currentTime
					v.currentTime = Math.min(end, v.currentTime + VIDEO_SEEK_SECONDS)
				}
				return true
			case SS_VIDEO_MUTE:
				setVideoMuted(it => !it)
				return true
			case SS_VIDEO_LOOP:
				setVideoLoop(it => !it)
				return true
			default:
				return false
		}
	}, [isVideoSlide])

	// Somewhere along the progress bar, as a fraction of the whole video. The
	// time is rounded down, so a click lands on the second it fell in rather
	// than being carried into the next one.
	const seekFraction = useCallback((frac) => {
		const v = isVideoSlide ? mediaRef.current : null
		if (!v || !isFinite(v.duration) || v.duration <= 0) {
			return
		}
		const f = clamp(frac, 0, 1)
		v.currentTime = Math.floor(f * v.duration)
	}, [isVideoSlide])

	const handleKeyPress = useCallback((event) => {

		// TODO make a switch statement

		if (handleVideoKey(event.key)) {
			return
		}

		if (event.key === SS_FORWARD || event.key === SS_FORWARD_CURSOR) {
			nextSlide()
		} else if (event.key === SS_BACK || event.key === SS_BACK_CURSOR) {
			prevSlide()
		} else if (event.key === SS_ROTATE_180) {
			rotation(180)
		} else if (event.key === SS_ROTATE_N90) {
			rotation(-90)
		} else if (event.key === SS_ROTATE_P90) {
			rotation(90)
		} else if (event.key === SS_WIDTH_SMALLER) {
			width(-10)
		} else if (event.key === SS_WIDTH_BIGGER) {
			width(10)
		} else if (event.key === SS_WIDTH_MAX) {
			width(null)
		} else if (event.key === SS_PAUSE) {
			setTimeoutValue(tv => tv === PAUSED_FOREVER ? PAUSE : PAUSED_FOREVER)
		} else if (event.key === SS_FAV) {
			toggleFavourite()
		} else if (event.key === SS_SWITCH_TO_FAVS) {
			setShowFavourites(it => !it)
		} else if (event.key === SS_CFG_LOAD) {
			setTimeoutValue(PAUSED_FOREVER)
			if (saveCfg) {
				setSaveCfg(false)
			}
			setLoadCfg(true)
		} else if (event.key === SS_CFG_DUP) {
			duplicate()
		} else if (event.key === SS_CFG_SAVE) {
			setTimeoutValue(PAUSED_FOREVER)
			if (loadCfg) {
				setLoadCfg(false)
			}
			setSaveCfg(true)
		} else if (event.key === SS_CFG_AUTO_SAVE) {
			setAutoSave(it => !it)
		} else if (event.key === SS_CONTROL_PANEL) {
			setShowControlPanel(it => !it)
		} else if (event.key === SS_CONTROL_PANEL_STYLE) {
			setControlPanelStyle(it => !it)
		}
	}, [nextSlide, prevSlide, rotation, width, toggleFavourite, duplicate, loadCfg, saveCfg, handleVideoKey])

	const scrollHandler = useCallback(() => {
		if (loadCfg || saveCfg) {
			return
		}
		// Only the slide the stage is built for can have a viewport recorded for
		// it. While a new picture is on its way anything that moves the page is
		// not the reader choosing a viewport.
		if (!natural || natural.key !== imgSrc) {
			return
		}
		if (imageState) {
			const t = parseInt(document.documentElement.scrollTop)
			const l = parseInt(document.documentElement.scrollLeft)
			const was = imageState.list[currentIndex].cfg.scroll
			if (was.t === t && was.l === l) {
				// onLoad scrolls the new slide into place, which fires a scroll
				// event of its own. Nothing moved, so nothing changed.
				return
			}
			const is = cloneImageState(imageState)
			is.list[currentIndex].cfg.scroll = { t, l }
			setImageState(is)
			markChanged()
		}

	}, [currentIndex, imageState, markChanged, natural, imgSrc, loadCfg, saveCfg])

	// Dragging the picture moves the page under it, so a viewport can be set
	// without going to the scroll bars. Touch is left alone: dragging to pan is
	// what the browser already does there, with a momentum this cannot match.
	const onPointerDownHandler = useCallback((e) => {
		if (e.pointerType === 'touch' || e.button !== 0) {
			return
		}
		// A drag that ended outside the picture leaves its click behind, so the
		// flag is cleared on the way in rather than trusted to be cleared on the
		// way out.
		swallowClick.current = false
		drag.current = {
			id: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			l: window.scrollX,
			t: window.scrollY
		}
		e.currentTarget.setPointerCapture(e.pointerId)
	}, [])

	const onPointerMoveHandler = useCallback((e) => {
		const d = drag.current
		if (!d || d.id !== e.pointerId) {
			return
		}
		const dx = e.clientX - d.x
		const dy = e.clientY - d.y
		if (Math.abs(dx) > DRAG_SLOP || Math.abs(dy) > DRAG_SLOP) {
			swallowClick.current = true
		}
		// The picture is to follow the pointer, so the page goes the other way.
		// Whatever is past the edge of the picture the browser trims off, the
		// same as it would for the scroll bars.
		window.scrollTo({ left: d.l - dx, top: d.t - dy, behavior: 'instant' })
	}, [])

	const onPointerUpHandler = useCallback((e) => {
		if (drag.current && drag.current.id === e.pointerId) {
			drag.current = null
		}
	}, [])

	const onClickHandler = useCallback((e) => {
		if (swallowClick.current) {
			swallowClick.current = false
			return
		}
		if (!imageState) {
			return
		}
		const is = cloneImageState(imageState)
		is.list[currentIndex].cfg.style = !is.list[currentIndex].cfg.style

		// Clicking zooms in on the spot that was clicked, so where on the
		// picture that was is noted down for the new size to be centred on. The
		// two modes show the same box at two sizes, so the fraction of the stage
		// the click fell at means the same thing in both. Nothing to note while
		// the picture is unmeasured - there is no stage to have clicked on.
		const stage = stageRef.current
		const r = stage ? stage.getBoundingClientRect() : null
		if (r && r.width > 0 && r.height > 0) {
			pendingFocus.current = {
				x: (e.clientX - r.left) / r.width,
				y: (e.clientY - r.top) / r.height
			}
		}

		setImageState(is)
		markChanged()
	}, [currentIndex, imageState, markChanged])

	const readNatural = useCallback((el, key) => {
		const size = naturalSizeOf(el)
		if (!size) {
			return
		}
		setNatural((was) => (was && was.key === key
			&& was.w === size.w && was.h === size.h)
			? was
			: { w: size.w, h: size.h, key })
	}, [])

	const onLoadHandler = useCallback((e) => {
		readNatural(e.target, imgSrc)
	}, [readNatural, imgSrc])

	// A video slide lasts as long as its video, so the end of the video is what
	// moves the slideshow on - with nothing in between, which is what makes one
	// video run straight into the next. A video the slideshow is holding on is
	// left where it finished.
	const onEndedHandler = useCallback(() => {
		setVideoPlaying(false)
		if (timeoutValue === PAUSED_FOREVER) {
			return
		}
		nextSlide()
	}, [nextSlide, timeoutValue])

	// There is no timer running on a video slide, so a file the browser cannot
	// play would hold the slideshow up for ever rather than for a moment.
	const onErrorHandler = useCallback(() => {
		console.log('Cannot play: ' + imgSrc)
		if (timeoutValue === PAUSED_FOREVER) {
			return
		}
		nextSlide()
	}, [nextSlide, timeoutValue, imgSrc])

	const loadObj = useCallback((obj, resetIndex = true) => {
		setImageState(obj)
		if (resetIndex) {
			setCurrentIndex(0)
		}
		changeSeq.current = 0
		setDirty(false)
		setSaveError(null)
		//setTimeoutValue(PAUSE)
	}, [])

	const scrollHandlerController = useCallback((enable) => {
		if (enable) {
			document.addEventListener('scroll', scrollHandler)
		} else {
			document.removeEventListener('scroll', scrollHandler)
		}

	}, [scrollHandler]);

	// A picture already in the browser cache can be complete before React has
	// attached onLoad, so measure here as well. naturalWidth is 0 until the
	// bytes are in, and onLoad picks it up then.
	useBeforePaint(() => {
		readNatural(mediaRef.current, imgSrc)
	}, [readNatural, imgSrc])

	useBeforePaint(() => {
		if (current) {
			wantScroll.current = { ...current.cfg.scroll }
		}
	}, [currentIndex, imgSrc, current])

	// The stage is only the right size once the picture has been measured, so
	// the saved viewport goes back on that render rather than on load. Holding
	// off until the measurement matches the src also stops us scrolling against
	// a stage still sized for the slide before, which the scroll handler would
	// take for the user moving and write over the saved viewport.
	//
	// Keyed on the slide, not on the picture: a duplicate shows the same file as
	// the slide it was made from, so moving between the two changes neither the
	// address nor the measurement, and only the index says they are not the same
	// slide with the same viewport.
	useBeforePaint(() => {
		if (!natural || natural.key !== imgSrc) {
			return
		}
		window.scrollTo({ left: wantScroll.current.l, top: wantScroll.current.t, behavior: 'instant' })
	}, [natural, imgSrc, currentIndex])

	// Centring the viewport on the spot that was clicked. This waits for the
	// commit that re-sized the stage: scrolling to a place the page is not yet
	// big enough to hold would only be clamped back, and the size the new mode
	// settles at depends on whether it needs scroll bars, which is not worth
	// predicting when it can be read off the page. Runs after every commit and
	// does nothing unless a click left a spot to centre on.
	useBeforePaint(() => {
		const focus = pendingFocus.current
		if (!focus || !stageRef.current) {
			return
		}
		pendingFocus.current = null
		const el = document.documentElement
		const r = stageRef.current.getBoundingClientRect()
		// Clamped to the room the page actually has, so that what is recorded as
		// this slide's viewport is where the page really ends up. A picture no
		// bigger than the viewport has nowhere to go and stays where it is.
		const to = {
			t: clamp(Math.round(r.top + window.scrollY + (focus.y * r.height) - (el.clientHeight / 2)),
				0, Math.max(0, el.scrollHeight - el.clientHeight)),
			l: clamp(Math.round(r.left + window.scrollX + (focus.x * r.width) - (el.clientWidth / 2)),
				0, Math.max(0, el.scrollWidth - el.clientWidth))
		}
		wantScroll.current = { ...to }
		window.scrollTo({ left: to.l, top: to.t, behavior: 'instant' })
		// Recorded against the slide, the same as scrolling there by hand would
		// be. Taken from the state as it stands rather than from the click, which
		// is a render behind by the time this runs.
		setImageState((was) => {
			if (!was) {
				return was
			}
			const had = was.list[currentIndex].cfg.scroll
			if (had.t === to.t && had.l === to.l) {
				return was
			}
			const is = cloneImageState(was)
			is.list[currentIndex].cfg.scroll = to
			return is
		})
	})

	useBeforePaint(() => {
		document.addEventListener('keydown', handleKeyPress)
		document.addEventListener('scroll', scrollHandler)

		return () => {
			document.removeEventListener('keydown', handleKeyPress)
			document.removeEventListener('scroll', scrollHandler)
		}
	}, [handleKeyPress, scrollHandler])

	useEffect(() => {
		if (!imageState) {
			return
		}
		// A video runs the slide itself: `ended` is what moves the slideshow on,
		// so no timer is started and the next slide cannot appear over the top
		// of a video that is still playing. It also means there is no pause
		// after a video the way there is after a picture - the next slide starts
		// the moment this one stops.
		if (isVideoSlide) {
			return
		}
		let timer = null
		if (timeoutValue > 0) {
			timer = setTimeout(nextSlide, timeoutValue)
		}

		return () => {
			if (timer) {
				clearTimeout(timer)
			}
		}
	}, [timeoutValue, imageState, nextSlide, isVideoSlide])

	// A video starts as soon as its slide is up, and the slideshow's own pause
	// stops it: on a video slide, pausing the slideshow and pausing the video
	// are the same thing. Pausing with the video button instead leaves the video
	// where it is, since nothing here runs again until the slide changes.
	useEffect(() => {
		const v = mediaRef.current
		if (!v || !isVideoSlide) {
			return
		}
		if (timeoutValue === PAUSED_FOREVER) {
			v.pause()
		} else {
			playMedia(v)
		}
	}, [isVideoSlide, imgSrc, currentIndex, timeoutValue])

	// React does not reliably put `muted` on the element itself, so it is set
	// here, which also covers a video that has only just been mounted.
	useEffect(() => {
		const v = mediaRef.current
		if (v && isVideoSlide) {
			v.muted = videoMuted
		}
	}, [videoMuted, isVideoSlide, imgSrc, currentIndex])

	// A slide the slideshow is holding on shows no video events to say it is not
	// playing, so the button is put back to `play` on the way in.
	useEffect(() => {
		setVideoPlaying(false)
	}, [imgSrc, currentIndex])

	if (!imageState || loadCfg) {
		return <LoadPage loadObj={loadObj} scrollHandlerController={scrollHandlerController} close={() => {
			setLoadCfg(false)
			setTimeoutValue(PAUSE)
		}} admin={imageState?.admin} />
	}

	if (saveCfg) {
		return <SavePage data={imageState} loadObj={loadObj} scrollHandlerController={scrollHandlerController} close={() => {
			setSaveCfg(false)
			setTimeoutValue(PAUSE)
		}} />
	}

	const thisOne = current
	const thisOneCfg = thisOne.cfg

	let scTop = thisOneCfg.scroll.t
	let scLeft = thisOneCfg.scroll.l
	let widthPercent = thisOneCfg.widthPercent
	let rotate = thisOneCfg.rotate
	let style = thisOneCfg.style
	let isFav = thisOne.fav === true

	// The stage is rebuilt for this slide as soon as its picture has been
	// measured, and not before: re-sizing the page while the next picture is
	// still on its way makes the browser pull the scroll position back inside
	// the smaller page, which looks exactly like the reader scrolling and would
	// be saved as the viewport they chose.
	if (natural && natural.key === imgSrc) {
		shown.current = { rotate, widthPercent, style }
	}
	const geo = shown.current

	// Stretched or left alone, rotation is the same move: give the stage the
	// size of the turned picture, then turn the picture inside it. The picture
	// is sized as a percentage of the stage, so one pair of numbers covers both
	// modes - the stage is what differs between them.
	const stageStyle = {}
	const imgStyle = {}
	const measured = natural !== null && geo !== null

	if (measured) {
		const box = rotatedBox(natural.w, natural.h, geo.rotate)
		if (geo.style) {
			// No stretching, so the picture is its own size times the zoom and
			// the page scrolls over it.
			const zoom = geo.widthPercent / 100
			stageStyle.width = (box.w * zoom) + 'px'
			stageStyle.height = (box.h * zoom) + 'px'
		} else {
			// Stretched: the turned picture is the width of the page.
			stageStyle.width = '100%'
			stageStyle.aspectRatio = `${box.w} / ${box.h}`
		}
		// A percentage of the stage width, which is a width the browser knows
		// outright in both modes, and a shape to take the height from. Nothing
		// here reads back the stage's height.
		imgStyle.width = ((natural.w / box.w) * 100) + '%'
		imgStyle.aspectRatio = `${natural.w} / ${natural.h}`
		// Negated: a stored angle counts anti-clockwise, the way the control
		// panel labels it and the way the backend used to render it, whereas CSS
		// angles go clockwise.
		imgStyle.transform = `translate(-50%, -50%) rotate(${-geo.rotate}deg)`
	}

	// Everything a video and a picture share: both are turned and zoomed by the
	// stage, both are dragged to move the viewport, and a click on either
	// switches display mode. A video carries no controls of its own - the video
	// row of the control panel drives it - so that a click on it still means
	// what a click on a picture means.
	const mediaProps = {
		src: imgSrc,
		ref: mediaRef,
		style: imgStyle,
		// The browser's own picture drag would otherwise start instead of ours.
		draggable: false,
		onPointerDown: onPointerDownHandler,
		onPointerMove: onPointerMoveHandler,
		onPointerUp: onPointerUpHandler,
		onPointerCancel: onPointerUpHandler,
		// Nothing to build a stage from until the first measurement comes in, so
		// the picture is left in the flow until then.
		className: measured ? 'stageimg' : styleToClass(style),
		onClick: onClickHandler
	}

	// Keyed on the slide and not just on the file, so that arriving at a video
	// always starts it from the beginning - including a duplicate of the slide
	// before it, which is the same file over again.
	const videoKey = currentIndex + '|' + imgSrc
	const media = isVideoSlide
		? <video
			{...mediaProps}
			key={videoKey}
			muted={videoMuted}
			loop={videoLoop}
			playsInline
			preload="auto"
			onLoadedMetadata={onLoadHandler}
			onPlay={() => setVideoPlaying(true)}
			onPause={() => setVideoPlaying(false)}
			onEnded={onEndedHandler}
			onError={onErrorHandler}
		/>
		: <img
			{...mediaProps}
			alt={`Slide ${currentIndex}`}
			onLoad={onLoadHandler} // reset timer
		/>

	const statusText =
		(showFavourites ? '[Favs] ' : '[All] ')
		+ (currentIndex + 1) + ' / ' + imageState.list.length
		//+ ' : ' + imageState.list[currentIndex]
		+ (rotate > 0 ? ' [' + rotate + 'deg]' : '')
		+ (widthPercent !== 100 ? ` ${widthPercent}%` : '')
		+ (timeoutValue === PAUSED_FOREVER ? ' [paused]' : '')
		+ ' ' + styleToClass(style)
		+ (scTop ? ' scT=' + scTop : '')
		+ (scLeft ? ' scL=' + scLeft : '')
		+ (isVideoSlide ? ' [video'
			+ (videoPlaying ? '' : ' stopped')
			+ (videoMuted ? ' muted' : '')
			+ (videoLoop ? ' loop' : '')
			+ ']' : '')
		+ (isFav ? ' [fav]' : '')
		+ (autoSave ? ' [autosave]' : '')
		+ (dirty ? ' *' : '')
		+ (saveError ? ' [' + saveError + ']' : '')

	// Debug
	if (false) {
		let db = []
		for (let i = 0; (i < imageState.list.length - 1) && (db.length < 2); ++i) {
			if (imageState.list[i].fav) {
				db = [...db, imageState.list[i]]
			}
		}
		console.log('--')
		console.log(JSON.stringify(db, null, 4))
	}

	const max = imageState ? imageState.list.length - 1 : 0

	return (
		<div>
			<ProgressBar cur={currentIndex} max={max} setCurrentIndex={setCurrentIndex} />
			{showControlPanel && <ControlPanel handleKeyPress={handleKeyPress} fav={isFav} controlPanelStyle={controlPanelStyle} autoSave={autoSave}
				isVideo={isVideoSlide} videoPlaying={videoPlaying} videoMuted={videoMuted} videoLoop={videoLoop}
				mediaRef={mediaRef} videoKey={videoKey} seekFraction={seekFraction} />}
			<Status statusText={statusText} fav={isFav} />
			<div className="stage" style={stageStyle} ref={stageRef}>
				{media}
			</div>
		</div>
	)
}
