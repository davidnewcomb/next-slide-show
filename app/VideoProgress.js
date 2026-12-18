'use client'

import { useEffect, useState } from 'react'

// Seconds as m:ss. Rounded down, so the number shown is the second the video
// has reached rather than the one it is on its way to.
const mmss = (secs) => {
	const t = Math.floor(secs)
	return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
}

// How far through the video is, filling whatever room is left on the video row,
// and a place to click to go somewhere else in it.
//
// It keeps its own count rather than the slideshow keeping it: a video says
// where it is about four times a second, and that is no reason to build the
// slide again. The video element is reached through the slideshow's ref and the
// component is keyed on the slide, so a new slide mounts a new one of these,
// which then listens to the video that came with it.
export default function VideoProgress(props) {
	const { mediaRef, seek } = props
	const [at, setAt] = useState({ t: 0, d: 0 })

	useEffect(() => {
		const v = mediaRef.current
		if (!v) {
			return
		}
		const update = () => setAt({
			t: v.currentTime,
			// Unknown until the metadata is in, and never known for a stream.
			d: isFinite(v.duration) ? v.duration : 0
		})
		update()
		// `timeupdate` covers it playing, `seeked` covers it being moved while
		// paused, and `loadedmetadata` is where the length comes from.
		const events = ['timeupdate', 'seeked', 'loadedmetadata', 'ended']
		events.forEach(e => v.addEventListener(e, update))
		return () => events.forEach(e => v.removeEventListener(e, update))
	}, [mediaRef])

	const done = at.d > 0 ? Math.max(0, Math.min(1, at.t / at.d)) : 0
	const pct = (done * 100) + '%'

	// Drawn as a background rather than as a bar inside a bar, so that there is
	// nothing in here for a click to land on but this element itself - which is
	// what makes the offset below the offset along the whole bar.
	const style = {
		background: `linear-gradient(to right, rgb(130, 200, 130) ${pct}, rgb(225, 225, 225) ${pct})`
	}

	// `offsetX` is measured in the bar's own frame, so it is the distance along
	// the bar whichever way round the control panel has been turned.
	const onClick = (e) => {
		if (at.d <= 0) {
			return
		}
		seek(e.nativeEvent.offsetX / e.currentTarget.clientWidth)
	}

	return (
		<div
			className="controlpanelprogress"
			style={style}
			onClick={onClick}
			title={`${mmss(at.t)} of ${mmss(at.d)} - click to jump`}
		>
			<span className="controlpanelprogresstext">{mmss(at.t)} / {mmss(at.d)}</span>
		</div>
	)
}
