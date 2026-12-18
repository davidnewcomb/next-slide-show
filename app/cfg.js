
export const BROWSER_IMAGE_DIR = '/api/img/'
export const PAUSE = 3 * 1000
export const IMAGE_CLASS_NAMES = ['responsive', 'none']

// What a slide may be. Videos are shown, turned and zoomed exactly as pictures
// are; where they differ is in how long the slide lasts, which is the length of
// the video rather than PAUSE.
export const IMAGE_EXTNS = ['.jpg', '.jpeg', '.png', '.webp', '.avif']
export const VIDEO_EXTNS = ['.mp4']
export const MEDIA_EXTNS = [...IMAGE_EXTNS, ...VIDEO_EXTNS]

// Taken from the name: the slideshow has nothing else to go on until the
// browser has the file, and it has to know which element to build before then.
export const isVideo = (src) => {
	if (!src) {
		return false
	}
	const s = src.toLowerCase()
	return VIDEO_EXTNS.some((e) => s.endsWith(e))
}

// How far the video control buttons jump.
export const VIDEO_SEEK_SECONDS = 10

export const SS_BACK = 'z'
export const SS_BACK_CURSOR = 'ArrowRight'

export const SS_FORWARD = 'x'
export const SS_FORWARD_CURSOR = 'ArrowLeft'
export const SS_PAUSE = 'p'
export const SS_CONTROL_PANEL = 'c'

export const SS_ROTATE_P90 = 'a'
export const SS_ROTATE_N90 = 's'
export const SS_ROTATE_180 = 'd'
export const SS_WIDTH_SMALLER = ','
export const SS_WIDTH_BIGGER = '.'
export const SS_WIDTH_MAX = '/'
export const SS_FAV = 'f'
export const SS_SWITCH_TO_FAVS = 'F'
export const SS_CFG_LOAD = 'L'
export const SS_CFG_SAVE = 'S'
export const SS_CFG_DUP = 'D'
export const SS_CONTROL_PANEL_STYLE = 'C'
export const SS_CFG_AUTO_SAVE = 'A'

export const SS_VIDEO_RESTART = 'r'
export const SS_VIDEO_BACK = 'b'
export const SS_VIDEO_PLAY_PAUSE = 'v'
export const SS_VIDEO_FORWARD = 'n'
export const SS_VIDEO_MUTE = 'm'
export const SS_VIDEO_LOOP = 'l'
