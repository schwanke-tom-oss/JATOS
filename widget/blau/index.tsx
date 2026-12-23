import { Script, Widget } from "scripting"
import { holeNeu, merkeOrdner } from "./ablage"

async function main() {
  let fehler = await holeNeu()
  if (fehler) {
    const los = await Dialog.confirm({
      title: "Ordner auswählen",
      message: `${fehler}\n\nTippe auf „Weiter“ und wähle in iCloud Drive den Ordner „Scriptable“.`,
      cancelLabel: "Abbrechen",
      confirmLabel: "Weiter",
    })
    if (los) {
      const wahl = await DocumentPicker.pickDirectoryBookmark({ preferredName: "Mein Tag" })
      if (wahl) {
        merkeOrdner(wahl.bookmarkName)
        fehler = await holeNeu()
        await Dialog.alert(
          fehler
            ? { title: "Das hat nicht geklappt", message: fehler }
            : { title: "Verbunden", message: "Das blaue Widget zeigt jetzt deine Daten." }
        )
      }
    }
  }
  Widget.reloadAll()
  Script.exit()
}

main()
