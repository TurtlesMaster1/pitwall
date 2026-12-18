import { youtubeEmbed } from "../fmt.js";

let youtube;
function youtubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtube) youtube = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    script.onerror = () => { youtube = null; reject(); };
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
  return youtube;
}

// Remote audio stays outside Web Audio because team hosts needn't support CORS.
// Both players start silent. Fade only once playback actually begins.
export function playAnthem(src, host, failed) {
  const embed = youtubeEmbed(src, true);
  let audio, frame, player, started, timer, closed = false, lastVolume = -1;
  const fail = () => { if (!closed) failed(); };
  function buffering() {
    clearTimeout(timer);
    timer = setTimeout(fail, 8000);
  }
  function playing() {
    clearTimeout(timer);
    started ??= performance.now();
  }
  buffering();
  if (embed) {
    youtubeAPI().then(YT => {
      if (closed) return;
      // Keep the video visible on both sides of the flag. The victory card is only shown in results.
      frame = document.createElement("iframe");
      frame.className = "bc__anthem";
      frame.title = "Team anthem";
      frame.allow = "autoplay; encrypted-media";
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      const url = new URL(embed);
      for (const [key, value] of Object.entries({ autoplay: 0, controls: 0, disablekb: 1, playsinline: 1,
        enablejsapi: 1, origin: location.origin })) url.searchParams.set(key, value);
      frame.src = url.href;
      host.append(frame);
      player = new YT.Player(frame, { events: {
        onReady({ target }) {
          if (closed) return;
          target.setVolume(0);
          target.playVideo();
        },
        onStateChange({ data }) {
          if (closed) return;
          if (data === YT.PlayerState.PLAYING) playing();
          if (data === YT.PlayerState.BUFFERING) buffering();
        },
        onError: fail, onAutoplayBlocked: fail,
      } });
    }).catch(fail);
  } else {
    audio = new Audio();
    audio.loop = true;
    audio.volume = 0;
    audio.onplaying = playing;
    audio.onwaiting = buffering;
    audio.onerror = fail;
    audio.src = src;
    audio.play().catch(fail);
  }
  return {
    mix(volume) {
      if (started == null) return;
      const v = volume * Math.min(1, (performance.now() - started) / 3000);
      if (audio) audio.volume = v;
      else if (lastVolume !== Math.round(v * 100)) player.setVolume(lastVolume = Math.round(v * 100));
    },
    dispose() {
      closed = true;
      clearTimeout(timer);
      player?.destroy();
      frame?.remove();
      if (audio) {
        audio.onplaying = audio.onwaiting = audio.onerror = null;
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    },
  };
}
