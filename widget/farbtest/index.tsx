import { Script, Widget } from "scripting"

async function main() {
  await Widget.preview({ family: "systemExtraLargePortrait" })
  Script.exit()
}

main()
