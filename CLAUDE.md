# Next Slide Show

Web based slide show which allows clients to resize, rotate, source images and remember client viewport of the picture.

Web site which starts with a "Load" page. The load page gets an absolute
file path from the user. The file is a slide show configuration file
which displays a series of files in a particular way.

The slideshow shows images (jpg, jpeg, png, webp, avif) and mp4 video. A video
is a slide like any other - it is stretched, zoomed, rotated and dragged by
exactly the same rules - and what is different about it is how long the slide
lasts.

## Tech stack

JavaScript, NextJS 14.1, React 18, Bootstrap 5.3

## Display modes

Each image file can be displayed in 2 modes: stretched so the image is 100% of the page width or no zooming.
When images are not stretched they are can be zoomed in to.
Clicking on the image switches between these modes.
Dragging the image moves the viewport, as do the browser's scroll bars.

## Image Control Panel

This panel lets you manipulate the image view and hop around the series.
The view of the image can be rotated, scaled or the viewport may be changed.

### Duplication

A referrence to an file may be duplicated so that it may have different settings.

### Video control

A second row of buttons appears under the control panel while a video is on
screen: back to the start, back 10s, play/pause, forward 10s, sound on/off and
repeat. How far through the video is fills the rest of that row, and clicking
along it jumps to that part of the video - to the second it was clicked in,
rounded down. None of it is written to the configuration file - it is how the viewer
is watching this sitting, not how the slide is to be shown. Videos start muted,
because a browser will not let a page play sound before it has been clicked on.

## Slide length

A picture is shown for PAUSE and then the slideshow moves on. A video is shown
for as long as the video runs: the end of the video is what moves the slideshow
on, so the next slide cannot appear over the top of a video that is still
playing, and there is no pause after a video the way there is after a picture.
One video therefore runs straight into the next. Pausing the slideshow pauses
the video with it, and repeat holds the slideshow on that video.

## Configuraton File

A slide show configuration (json) file describes how to display the images in this folder. It's name is in the format cfg-*.json.

```
{
    "cfg": {                                // Initial configurataion in some cases used to build "list" attribute
        "from": 161,
        "to": 1,
        "padding": 0,
        "pattern": "",
        "dir": "/path/to/img-folder"        // Path to folder where this cfg file is
    },
    "list": [                                // One entry per file in folder
        {
            "src": "Red-Arrows-12-001.jpg",  // Filename
            "fav": true                      // Is in the favourites sub-list
            "inc": false,                    // Include in slideshow
            "cfg": {                         // Configuration of picture
                "style": false,              // false is no style on picture, true is picture is forced to be width of screen
                "widthPercent": 100,         // Magification
                "rotate": 270,               // Rotation
                "scroll": {                  // Client widnow scroll
                    "t": 0,                  // css top
                    "l": 0                   // css left
                }
            }
        }
    ]
    "admin": {
        "version": 3,                           // version of file
        "updated": "2025-07-21T00:55:10.554Z",  // updated time
        "created": "2025-07-20T04:07:38.135Z",  // created time
        "filename": "/path/to/img-folder/cfg-red-arrows-01.json"  // This configurations absolute folder
    }
}
```

## Save

All the changes are kept at the front end until the user want to save them.
Auto save coming soon.
