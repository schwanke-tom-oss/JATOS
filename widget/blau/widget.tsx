import { Image, Link, Rectangle, Text, TimerIntervalLabel, Widget, ZStack } from "scripting"
import { BILD, holeNeu, Stand, stand } from "./ablage"

const MALEN = "scriptable:///run?scriptName=Mein%20Tag&blau=1"
const DURCHSICHTIG = "rgba(255,255,255,0.01)"
const { width, height } = Widget.displaySize

function MeinTag({ s, jetzt }: { s: Stand; jetzt: number }) {
  const t = s.timer
  const alt = jetzt - s.am > 3 * 36e5
  const d = new Date(s.am)
  const zwei = (n: number) => String(n).padStart(2, "0")
  return (
    <ZStack alignment="topLeading" frame={{ width, height }}>
      <Image
        filePath={BILD}
        resizable
        widgetAccentedRenderingMode="fullColor"
        frame={{ width, height }}
      />
      {t ? (
        <TimerIntervalLabel
          from={Math.min(jetzt, t.ende)}
          to={t.ende}
          font={{ name: "DINCondensed-Bold", size: 29 }}
          foregroundStyle="white"
          multilineTextAlignment="trailing"
          lineLimit={1}
          minScaleFactor={0.7}
          frame={{ width: 110, height: 34, alignment: "trailing" }}
          offset={{ x: t.x * width - 110, y: t.y * height - 26 }}
        />
      ) : null}
      {alt ? (
        <Text
          font={11}
          foregroundStyle="white"
          opacity={0.6}
          frame={{ width: 150, height: 16, alignment: "trailing" }}
          offset={{ x: width - 170, y: height - 58 }}
        >
          {`Stand ${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}. ${zwei(d.getHours())}:${zwei(d.getMinutes())}`}
        </Text>
      ) : null}
      <Link url={MALEN}>
        <Rectangle fill={DURCHSICHTIG} frame={{ width, height }} />
      </Link>
    </ZStack>
  )
}

async function main() {
  const fehler = await holeNeu()
  const jetzt = Date.now()
  const s = stand()
  const bald = jetzt + 15 * 6e4
  const ende = s && s.timer ? s.timer.ende + 2000 : bald
  const date = new Date(Math.max(jetzt + 6e4, Math.min(bald, ende)))
  Widget.present(
    s ? <MeinTag s={s} jetzt={jetzt} /> : <Text padding={20}>{fehler || "Noch kein Bild."}</Text>,
    { policy: "after", date }
  )
}

main()
