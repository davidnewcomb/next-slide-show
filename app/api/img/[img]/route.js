'use server'

import { NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'

const getExtn = (imagePath) => {
	const ee = path.extname(imagePath).slice(1).toLowerCase()
	console.log(`filename=${imagePath} extension=${ee}`)
	if (ee === 'jpg') {
		return 'jpeg'
	}
	return ee
}

const fileToMimeType = (imagePath) => {
	const ee = getExtn(imagePath)
	return 'image/' + ee
}

// The file is served exactly as it sits on disk. Rotation and zoom are the
// client's job now, so the same bytes serve every view of a picture and the
// browser cache gets a hit instead of this route re-rendering the image.
export async function GET(request, props) {
	const { searchParams } = new URL(request.url)
	const urlText = searchParams.get('dir') ?? ''
	const url = decodeURI(urlText)

	const { params } = props

	const { img } = params

	if (!img) {
		return NextResponse.json({ error: 'Image name is required' }, { status: 400 })
	}

	const imagePath = path.join(url, img)

	if (!fs.existsSync(imagePath)) {
		const m = 'Image not found: ' + imagePath
		console.log(m)
		return NextResponse.json({ error: m }, { status: 404 })
	}

	console.log('Load=' + imagePath)

	return new NextResponse(fs.readFileSync(imagePath), {
		status: 200,
		headers: {
			"Content-Type": fileToMimeType(imagePath)
		}
	})
}
