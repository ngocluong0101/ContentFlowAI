"""Builds FFmpeg argument lists from a ProcessSpec. Pure functions, no I/O.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from app.video_engine.spec import Logo, ProcessSpec, Segment

IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}


@dataclass(frozen=True)
class Source:
    path: Path
    width: int
    height: int
    duration: float
    fps: float
    has_audio: bool


@dataclass(frozen=True)
class Insert:
    """A video played before or after the clip."""

    path: Path
    duration: float
    has_audio: bool


def _logo_position(logo: Logo) -> str:
    x = str(logo.margin) if "left" in logo.position else f"W-w-{logo.margin}"
    y = str(logo.margin) if "top" in logo.position else f"H-h-{logo.margin}"
    return f"{x}:{y}"


def _asset_input(path: Path) -> list[str]:
    loop = ["-loop", "1"] if path.suffix.lower() in IMAGE_SUFFIXES else ["-stream_loop", "-1"]
    return [*loop, "-i", f"file:{path}"]


def build_args(
    source: Source,
    spec: ProcessSpec,
    segments: Sequence[Segment],
    output: Path,
    *,
    subtitles_file: str | None = None,
    background: Path | None = None,
    logo: Path | None = None,
    intro: Insert | None = None,
    outro: Insert | None = None,
    encoder: str = "cpu",
) -> list[str]:
    """`subtitles_file` is a bare name relative to the FFmpeg working directory: filter paths
    need fragile escaping on Windows, a bare name needs none.

    Several segments are joined into one output in the given order."""
    inputs: list[str] = []
    graph: list[str] = []
    length = 0.0
    for segment in segments:
        part = min(segment.end, source.duration) - segment.start
        length += part
        inputs += ["-ss", f"{segment.start:.3f}", "-t", f"{part:.3f}", "-i", f"file:{source.path}"]
    if not segments:
        length = source.duration
        inputs += ["-i", f"file:{source.path}"]
    next_input = max(len(segments), 1)
    sound = spec.audio == "keep" and source.has_audio
    picture, audio = "0:v", "0:a:0"
    if next_input > 1:
        pads = "".join(f"[{i}:v][{i}:a:0]" if sound else f"[{i}:v]" for i in range(next_input))
        graph.append(f"{pads}concat=n={next_input}:v=1:a={int(sound)}[joined]" + ("[sound]" if sound else ""))
        picture, audio = "joined", "sound"
    length /= spec.speed
    fps = spec.fps or (source.fps or 30 if spec.speed != 1 or intro or outro else None)

    first = ["setsar=1"]
    width, height = source.width, source.height
    if spec.crop:
        c = spec.crop
        first.append(f"crop={c.width}:{c.height}:{c.x}:{c.y}")
        width, height = c.width, c.height
    if spec.speed != 1:
        first.append(f"setpts=PTS/{spec.speed:g}")
    graph.append(f"[{picture}]{','.join(first)}[base]")
    current = "base"

    if spec.width and spec.height:
        w, h = spec.width, spec.height
        cover = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"
        contain = f"scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2"
        if spec.fit == "crop":
            graph.append(f"[{current}]{cover},setsar=1[fit]")
        elif spec.fit == "pad":
            color = "0x" + spec.pad_color[1:]
            graph.append(f"[{current}]{contain},pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color={color},setsar=1[fit]")
        elif spec.fit == "background" and background:
            inputs += _asset_input(background)
            graph.append(f"[{next_input}:v]{cover},setsar=1[bg]")
            graph.append(f"[{current}]{contain}[fg]")
            graph.append("[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,setsar=1[fit]")
            next_input += 1
        else:
            # Blurring a quarter-size copy looks the same and is far cheaper.
            sw, sh = max(w // 8 * 2, 2), max(h // 8 * 2, 2)
            small = f"scale={sw}:{sh}:force_original_aspect_ratio=increase,crop={sw}:{sh}"
            graph.append(f"[{current}]split=2[a][b]")
            graph.append(f"[a]{small},gblur=sigma=12,scale={w}:{h},eq=brightness=-0.08[bg]")
            graph.append(f"[b]{contain}[fg]")
            graph.append("[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[fit]")
        current = "fit"
        width, height = w, h
    elif width % 2 or height % 2:
        graph.append(f"[{current}]crop=trunc(iw/2)*2:trunc(ih/2)*2[fit]")
        current = "fit"
        width, height = width // 2 * 2, height // 2 * 2

    if spec.logo and logo:
        inputs += _asset_input(logo)
        logo_width = max(int(width * spec.logo.width_percent / 100) // 2 * 2, 2)
        graph.append(
            f"[{next_input}:v]scale={logo_width}:-1,format=rgba,colorchannelmixer=aa={spec.logo.opacity:.2f}[logo]"
        )
        graph.append(f"[{current}][logo]overlay={_logo_position(spec.logo)}:shortest=1[branded]")
        current = "branded"
        next_input += 1

    last = []
    if fps:
        last.append(f"fps={fps:g}")
    if subtitles_file:
        last.append(f"ass={subtitles_file}")
    fade_in, fade_out = min(spec.fade_in, length / 2), min(spec.fade_out, length / 2)
    if fade_in:
        last.append(f"fade=t=in:st=0:d={fade_in:.2f}")
    if fade_out:
        last.append(f"fade=t=out:st={length - fade_out:.3f}:d={fade_out:.2f}")
    last.append("format=yuv420p")
    graph.append(f"[{current}]{','.join(last)}[out]")

    filters = []
    if spec.speed != 1:
        filters.append(f"atempo={spec.speed:g}")
    if spec.volume != 1:
        filters.append(f"volume={spec.volume:g}")
    if spec.normalize_loudness:
        filters.append("loudnorm=I=-16:TP=-1.5:LRA=11")
    if fade_in:
        filters.append(f"afade=t=in:st=0:d={fade_in:.2f}")
    if fade_out:
        filters.append(f"afade=t=out:st={length - fade_out:.3f}:d={fade_out:.2f}")

    video_out, audio_out = "[out]", ""
    if intro or outro:
        silence = "anullsrc=r=48000:cl=stereo"
        even = "aresample=48000,aformat=channel_layouts=stereo,apad"
        main = f"[{audio}]{','.join([*filters, even])}" if sound else silence
        graph.append(f"{main},atrim=0:{length:.3f}[mainsound]")
        parts = []
        for name, insert in (("intro", intro), ("main", None), ("outro", outro)):
            if name == "main":
                parts.append("[out][mainsound]")
            elif insert:
                inputs += ["-i", f"file:{insert.path}"]
                graph.append(
                    f"[{next_input}:v]scale={width}:{height}:force_original_aspect_ratio=decrease:"
                    f"force_divisible_by=2,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,"
                    f"fps={fps:g},format=yuv420p[{name}]"
                )
                own = f"[{next_input}:a:0]{even}" if insert.has_audio else silence
                graph.append(f"{own},atrim=0:{insert.duration:.3f}[{name}sound]")
                parts.append(f"[{name}][{name}sound]")
                next_input += 1
                length += insert.duration
        graph.append(f"{''.join(parts)}concat=n={len(parts)}:v=1:a=1[all][allsound]")
        video_out, audio_out = "[all]", "[allsound]"
    elif sound:
        audio_out = audio
        if filters or (next_input > 1 and audio == "sound"):
            graph.append(f"[{audio}]{','.join(filters) or 'anull'}[mixed]")
            audio_out = "[mixed]"

    args = [*inputs, "-filter_complex", ";".join(graph), "-map", video_out]
    webm = spec.container == "webm"
    if audio_out:
        args += ["-map", audio_out]
        args += ["-c:a", "libopus" if webm else "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2"]
    else:
        args += ["-an"]

    gop = max(round((fps or source.fps or 30) * 2), 1)
    if webm:
        rate = ["-b:v", f"{spec.video_bitrate_kbps}k"] if spec.video_bitrate_kbps else ["-crf", "32", "-b:v", "0"]
        args += ["-c:v", "libvpx-vp9", "-row-mt", "1", "-cpu-used", "4", *rate]
    else:
        if spec.video_bitrate_kbps:
            k = spec.video_bitrate_kbps
            rate = ["-b:v", f"{k}k", "-maxrate", f"{int(k * 1.5)}k", "-bufsize", f"{k * 2}k"]
        else:
            rate = ["-rc", "vbr", "-cq", "21", "-b:v", "0"] if encoder == "nvidia" else ["-crf", "20"]
        codec = ["h264_nvenc", "-preset", "p5"] if encoder == "nvidia" else ["libx264", "-preset", "veryfast"]
        args += ["-c:v", *codec, "-profile:v", "high", *rate]
        # Meta asks for a closed GOP of 2 to 5 seconds.
        args += ["-g", str(gop), "-flags", "+cgop"]
        if spec.container in ("mp4", "mov"):
            args += ["-movflags", "+faststart"]
    # Looping inputs are infinite, so always bound the output.
    args += ["-t", f"{length:.3f}", "-map_metadata", "-1", f"file:{output}"]
    return args


def estimate_size(source_size: int, source_duration: float, length: float, bitrate_kbps: int | None) -> int:
    if bitrate_kbps:
        return int(length * (bitrate_kbps + 160) * 125 * 1.2)
    share = length / source_duration if source_duration else 1
    return int(max(source_size * share, length * 1_000_000) * 1.5)
