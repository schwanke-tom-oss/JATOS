import { Image, Path, Script, Widget } from "scripting"

const { width, height } = Widget.displaySize

Widget.present(
  <Image
    filePath={Path.join(Script.directory, "bild.jpg")}
    resizable
    widgetAccentedRenderingMode="fullColor"
    frame={{ width, height }}
  />
)
