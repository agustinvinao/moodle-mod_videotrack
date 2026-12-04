// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * AMD module to handle custom video controls.
 *
 * @module     mod_videotrack/controls
 * @copyright  2026 EduPlugins Studio
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['jquery'], function($) {
    return {
        init: function(isYouTube) {
            var playPauseBtn = $('#vt-play-pause-btn');
            var playPauseIcon = playPauseBtn.find('i');
            var skipBackBtn = $('#vt-skip-back-btn');
            var skipForwardBtn = $('#vt-skip-forward-btn');
            var muteBtn = $('#vt-mute-btn');
            var muteIcon = muteBtn.find('i');
            var volumeSlider = $('#vt-volume-slider');
            var ccBtn = $('#vt-cc-btn');
            var customCaptions = $('#vt-custom-captions');
            var fullscreenBtn = $('#vt-fullscreen-btn');
            var pipBtn = $('#vt-pip-btn');
            var copyTimeBtn = $('#vt-copy-time-btn');
            var speedBtn = $('#vt-speed-btn');
            var theaterBtn = $('#vt-theater-btn');
            var seekSlider = $('#vt-seek-slider');
            var timeDisplay = $('#vt-time-display');
            var wrapper = $('.vt-player-wrapper')[0];
            var video = document.getElementById('videotrack-player');
            var isSeeking = false;
            var parsedCues = [];

            // Start in paused visual state so controls are visible initially
            $(wrapper).addClass('vt-is-paused');

            var parseTimestamp = function(timeStr) {
                var clean = $.trim(timeStr).replace(',', '.');
                var parts = clean.split(':');
                if (parts.length === 3) {
                    return (parseFloat(parts[0]) * 3600) + (parseFloat(parts[1]) * 60) + parseFloat(parts[2]);
                } else if (parts.length === 2) {
                    return (parseFloat(parts[0]) * 60) + parseFloat(parts[1]);
                }
                return 0;
            };

            var parseSubtitleText = function(rawText) {
                var cues = [];
                if (!rawText) {
                    return cues;
                }
                var bom = String.fromCharCode(0xFEFF);
                var cr = String.fromCharCode(13);
                var lf = String.fromCharCode(10);
                var tab = String.fromCharCode(9);
                var normalized = rawText;
                if (normalized.indexOf(bom) === 0) {
                    normalized = normalized.substring(1);
                }
                normalized = normalized.split(cr + lf).join(lf).split(cr).join(lf);
                var blocks = normalized.split(new RegExp(lf + '[ ' + tab + ']*' + lf));
                var wsRegex = new RegExp('[ ' + tab + ']+');
                for (var i = 0; i < blocks.length; i++) {
                    var lines = $.trim(blocks[i]).split(lf);
                    if (lines.length === 0) {
                        continue;
                    }
                    var timeLineIdx = -1;
                    for (var j = 0; j < lines.length; j++) {
                        if (lines[j].indexOf('-->') !== -1) {
                            timeLineIdx = j;
                            break;
                        }
                    }
                    if (timeLineIdx !== -1) {
                        var times = lines[timeLineIdx].split('-->');
                        if (times.length >= 2) {
                            var start = parseTimestamp(times[0]);
                            var endPart = $.trim(times[1]).split(wsRegex)[0];
                            var end = parseTimestamp(endPart);
                            var textLines = lines.slice(timeLineIdx + 1);
                            var cueText = $.trim(textLines.join(lf));
                            if (cueText !== '') {
                                cues.push({
                                    start: start,
                                    end: end,
                                    text: cueText
                                });
                            }
                        }
                    }
                }
                return cues;
            };

            // Load and parse .vtt or .srt directly so subtitles work reliably in all browsers
            var trackEl = document.getElementById('vt-captions-track');
            var hasCustomTrack = !!(trackEl && trackEl.getAttribute('src'));
            var captionsEnabled = hasCustomTrack;
            if (hasCustomTrack) {
                $.ajax({
                    url: trackEl.getAttribute('src'),
                    dataType: 'text',
                    success: function(data) {
                        parsedCues = parseSubtitleText(data);
                        renderActiveCues();
                    }
                });
            }

            var formatTime = function(seconds, forceHours) {
                if (isNaN(seconds)) {
                    return forceHours ? "0:00:00" : "0:00";
                }
                var h = Math.floor(seconds / 3600);
                var m = Math.floor((seconds % 3600) / 60);
                var s = Math.floor(seconds % 60);

                if (h > 0 || forceHours) {
                    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
                } else {
                    return m + ":" + (s < 10 ? "0" : "") + s;
                }
            };

            var updateTimeUI = function(currentTime, duration) {
                var isResumeActive = $('#vt-resume-overlay').is(':visible');
                if (isResumeActive) {
                    var targetPercent = Number($('#vt-progress-text').text().replace('%', '')) || 0;
                    seekSlider.val(targetPercent);
                    seekSlider.css('--vt-progress', targetPercent + '%');
                    var targetTime = duration > 0 ? (targetPercent / 100) * duration : 0;
                    var hasHrs = duration >= 3600;
                    timeDisplay.text(formatTime(targetTime, hasHrs) + ' / ' + formatTime(duration, hasHrs));
                    return;
                }

                if (!isSeeking && duration > 0) {
                    var pct = (currentTime / duration) * 100;
                    seekSlider.val(pct);
                    seekSlider.css('--vt-progress', pct + '%');
                }
                var hasHours = duration >= 3600;
                timeDisplay.text(formatTime(currentTime, hasHours) + ' / ' + formatTime(duration, hasHours));
            };

            var renderActiveCues = function() {
                if (!video || !hasCustomTrack || !captionsEnabled || parsedCues.length === 0) {
                    customCaptions.hide().empty();
                    return;
                }

                var ct = video.currentTime || 0;
                var lines = [];
                var lf = String.fromCharCode(10);
                var i;

                for (i = 0; i < parsedCues.length; i++) {
                    if (ct >= parsedCues[i].start && ct <= parsedCues[i].end) {
                        var safeParsed = $('<div>').text(parsedCues[i].text).html().split(lf).join('<br>');
                        lines.push(safeParsed);
                    }
                }

                if (lines.length > 0) {
                    customCaptions.html('<span class="vt-caption-box">' + lines.join('<br>') + '</span>').show();
                } else {
                    customCaptions.hide().empty();
                }
            };

            var togglePlay = function() {
                if ($('#vt-resume-overlay').is(':visible')) {
                    if (window.videotrackResume) {
                        window.videotrackResume();
                    }
                    return;
                }

                if (isYouTube && window.ytPlayer && window.ytPlayer.getPlayerState) {
                    var state = window.ytPlayer.getPlayerState();
                    if (state === 1) {
                        window.ytPlayer.pauseVideo();
                    } else {
                        window.ytPlayer.playVideo();
                    }
                } else if (video) {
                    if (video.paused) {
                        video.play();
                    } else {
                        video.pause();
                    }
                }
            };

            var toggleMute = function() {
                var level = Number(volumeSlider.val());
                if (isYouTube && window.ytPlayer) {
                    if (window.ytPlayer.isMuted()) {
                        window.ytPlayer.unMute();
                        setMuteIcon(level, false);
                    } else {
                        window.ytPlayer.mute();
                        setMuteIcon(level, true);
                    }
                } else if (video) {
                    video.muted = !video.muted;
                    setMuteIcon(level, video.muted);
                }
            };

            // Volume slider (0–1), remembered in this browser. Mute keeps the level; moving the slider unmutes.
            var VOLUME_KEY = 'mod_videotrack_volume';
            var setMuteIcon = function(level, muted) {
                muteIcon.removeClass('fa-volume-up fa-volume-down fa-volume-off');
                muteIcon.addClass(muted || level === 0 ? 'fa-volume-off' : (level < 0.5 ? 'fa-volume-down' : 'fa-volume-up'));
            };
            var applyVolume = function(level) {
                level = Math.max(0, Math.min(1, Number(level) || 0));
                if (isYouTube && window.ytPlayer && typeof window.ytPlayer.setVolume === 'function') {
                    window.ytPlayer.setVolume(Math.round(level * 100));
                    if (level > 0 && window.ytPlayer.isMuted()) {
                        window.ytPlayer.unMute();
                    }
                } else if (video) {
                    video.volume = level;
                    if (level > 0) {
                        video.muted = false;
                    }
                }
                volumeSlider.val(level);
                volumeSlider.css('--vt-volume', (level * 100) + '%');
                setMuteIcon(level, false);
            };
            var readStoredVolume = function() {
                try {
                    var stored = parseFloat(window.localStorage.getItem(VOLUME_KEY));
                    return isNaN(stored) ? 1 : Math.max(0, Math.min(1, stored));
                } catch (e) {
                    return 1;
                }
            };

            var toggleCaptions = function() {
                captionsEnabled = !captionsEnabled;
                if (captionsEnabled) {
                    ccBtn.addClass('vt-cc-active');
                } else {
                    ccBtn.removeClass('vt-cc-active');
                }
                renderActiveCues();
            };

            // Playback speed: cycles 1x → 1.25x → 1.5x → 1.75x → 2x → 1x and is remembered in this browser.
            var SPEEDS = [1, 1.25, 1.5, 1.75, 2];
            var SPEED_KEY = 'mod_videotrack_playbackrate';
            var currentSpeed = 1;
            var readStoredSpeed = function() {
                try {
                    var stored = parseFloat(window.localStorage.getItem(SPEED_KEY));
                    return SPEEDS.indexOf(stored) !== -1 ? stored : 1;
                } catch (e) {
                    return 1;
                }
            };
            var applySpeed = function(rate) {
                currentSpeed = rate;
                if (isYouTube && window.ytPlayer && typeof window.ytPlayer.setPlaybackRate === 'function') {
                    window.ytPlayer.setPlaybackRate(rate);
                } else if (video) {
                    video.playbackRate = rate;
                }
                speedBtn.text(rate + 'x');
                speedBtn.toggleClass('vt-speed-active', rate !== 1);
            };
            var cycleSpeed = function() {
                var next = SPEEDS[(SPEEDS.indexOf(currentSpeed) + 1) % SPEEDS.length];
                applySpeed(next);
                try {
                    window.localStorage.setItem(SPEED_KEY, String(next));
                } catch (e) {
                    // Storage unavailable (private mode): the speed still applies to this page.
                }
            };

            var markFullscreenTransition = function() {
                window.vtFullscreenTransitionUntil = Date.now() + 1200;
                try {
                    if (window.parent && window.parent !== window) {
                        window.parent.vtFullscreenTransitionUntil = Date.now() + 1200;
                    }
                } catch (e) {
                    // Ignore cross-origin frame access errors.
                }
            };

            var toggleFullscreen = function() {
                markFullscreenTransition();
                if (!document.fullscreenElement && !document.webkitFullscreenElement && !document.msFullscreenElement) {
                    if (wrapper.requestFullscreen) {
                        wrapper.requestFullscreen();
                    } else if (wrapper.webkitRequestFullscreen) {
                        wrapper.webkitRequestFullscreen();
                    } else if (wrapper.msRequestFullscreen) {
                        wrapper.msRequestFullscreen();
                    }
                    fullscreenBtn.find('i').removeClass('fa-expand').addClass('fa-compress');
                } else {
                    if (document.exitFullscreen) {
                        document.exitFullscreen();
                    } else if (document.webkitExitFullscreen) {
                        document.webkitExitFullscreen();
                    } else if (document.msExitFullscreen) {
                        document.msExitFullscreen();
                    }
                    fullscreenBtn.find('i').removeClass('fa-compress').addClass('fa-expand');
                }
            };

            // Theater mode: the player takes the whole browser tab (16:9, as large as fits) over a dark backdrop,
            // without the browser's fullscreen. Exit with the same button, Esc or a click on the backdrop.
            var theaterBackdrop = null;
            var setTheater = function(on) {
                $(wrapper).toggleClass('vt-is-theater', on);
                $('body').toggleClass('vt-theater-open', on);
                theaterBtn.toggleClass('vt-theater-active', on);
                if (on && !theaterBackdrop) {
                    theaterBackdrop = $('<div class="vt-theater-backdrop"></div>').appendTo('body');
                    theaterBackdrop.on('click', function() {
                        setTheater(false);
                    });
                } else if (!on && theaterBackdrop) {
                    theaterBackdrop.remove();
                    theaterBackdrop = null;
                }
            };

            var getPlayerDuration = function() {
                if (isYouTube && window.ytPlayer && typeof window.ytPlayer.getDuration === 'function') {
                    return Number(window.ytPlayer.getDuration()) || 0;
                }
                if (video && video.duration) {
                    return Number(video.duration) || 0;
                }
                return 0;
            };

            var clampSeekPercent = function(rawPercent) {
                var pct = Number(rawPercent) || 0;
                if (typeof window.videotrackGetMaxAllowedPercent === 'function') {
                    var maxPct = window.videotrackGetMaxAllowedPercent(getPlayerDuration());
                    if (pct > maxPct) {
                        pct = maxPct;
                    }
                }
                return pct;
            };

            var onSeek = function() {
                if ($('#vt-resume-overlay').is(':visible')) {
                    $('#vt-resume-overlay').fadeOut(150);
                }
                var percent = clampSeekPercent(seekSlider.val());
                seekSlider.val(percent);
                seekSlider.css('--vt-progress', percent + '%');
                if (isYouTube && window.ytPlayer) {
                    var duration = window.ytPlayer.getDuration();
                    if (duration > 0) {
                        window.ytPlayer.seekTo((percent / 100) * duration, true);
                    }
                } else if (video && video.duration) {
                    video.currentTime = (percent / 100) * video.duration;
                    renderActiveCues();
                }
            };

            // Skip back/forward 15 seconds. Forward never goes past what the activity allows to be reached
            // (same limit as the seek bar), so it cannot be used to skip unwatched parts when that is restricted.
            var SKIP_SECONDS = 15;
            var skipBy = function(delta) {
                var duration = getPlayerDuration();
                if (duration <= 0) {
                    return;
                }
                var current = (isYouTube && window.ytPlayer && window.ytPlayer.getCurrentTime) ?
                    (Number(window.ytPlayer.getCurrentTime()) || 0) : (video ? video.currentTime : 0);
                var targetPercent = clampSeekPercent(Math.max(0, Math.min(duration, current + delta)) / duration * 100);
                var target = (targetPercent / 100) * duration;
                if (isYouTube && window.ytPlayer && window.ytPlayer.seekTo) {
                    window.ytPlayer.seekTo(target, true);
                } else if (video) {
                    video.currentTime = target;
                    renderActiveCues();
                }
                updateTimeUI(target, duration);
            };

            // Link to a moment: the button copies "[12:34 · Activity](view.php?id=…&t=754)" (Markdown, e.g. for notes);
            // opening a URL with t=<seconds> starts the video there (within what the seek bar allows).
            var getCurrentSeconds = function() {
                if (isYouTube && window.ytPlayer && typeof window.ytPlayer.getCurrentTime === 'function') {
                    return Number(window.ytPlayer.getCurrentTime()) || 0;
                }
                return video ? video.currentTime : 0;
            };
            var copyTimeLink = function() {
                var seconds = Math.floor(getCurrentSeconds());
                var url = new URL(window.location.href);
                url.searchParams.set('t', String(seconds));
                url.hash = '';
                var name = $.trim(String(copyTimeBtn.data('activity-name') || '')).replace(/[[\]]/g, '');
                var label = formatTime(seconds, getPlayerDuration() >= 3600) + (name ? ' · ' + name : '');
                var text = '[' + label + '](' + url.toString() + ')';
                var icon = copyTimeBtn.find('i');
                var flash = function(cls) {
                    icon.removeClass('fa-link').addClass(cls);
                    setTimeout(function() {
                        icon.removeClass(cls).addClass('fa-link');
                    }, 1500);
                };
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text).then(function() {
                        flash('fa-check');
                    }, function() {
                        window.prompt('Copy:', text);
                    });
                } else {
                    window.prompt('Copy:', text);
                }
            };
            var startAt = (function() {
                var t = parseInt(new URL(window.location.href).searchParams.get('t'), 10);
                return isNaN(t) || t <= 0 ? 0 : t;
            })();
            var seekToStart = function() {
                var duration = getPlayerDuration();
                if (!startAt || duration <= 0) {
                    return false;
                }
                var target = (clampSeekPercent(Math.min(startAt, duration) / duration * 100) / 100) * duration;
                $('#vt-resume-overlay').hide();
                if (isYouTube && window.ytPlayer && window.ytPlayer.seekTo) {
                    window.ytPlayer.seekTo(target, true);
                } else if (video) {
                    video.currentTime = target;
                }
                updateTimeUI(target, duration);
                startAt = 0;
                return true;
            };

            // Picture-in-picture (HTML5 video, where the browser supports it): the video floats over other windows.
            var pipSupported = !!(video && document.pictureInPictureEnabled && video.requestPictureInPicture &&
                !video.disablePictureInPicture);
            var togglePictureInPicture = function() {
                if (!pipSupported) {
                    return;
                }
                if (document.pictureInPictureElement) {
                    document.exitPictureInPicture();
                } else {
                    video.requestPictureInPicture().catch(function() {
                        // Not allowed right now (e.g. metadata not loaded yet): nothing to do.
                    });
                }
            };

            // Event Listeners
            if (pipSupported) {
                pipBtn.prop('hidden', false).on('click', togglePictureInPicture);
                video.addEventListener('enterpictureinpicture', function() {
                    pipBtn.addClass('vt-pip-active');
                });
                video.addEventListener('leavepictureinpicture', function() {
                    pipBtn.removeClass('vt-pip-active');
                });
            }
            copyTimeBtn.on('click', copyTimeLink);
            skipBackBtn.on('click', function() {
                skipBy(-SKIP_SECONDS);
            });
            skipForwardBtn.on('click', function() {
                skipBy(SKIP_SECONDS);
            });
            playPauseBtn.on('click', togglePlay);
            muteBtn.on('click', toggleMute);
            volumeSlider.on('input', function() {
                applyVolume($(this).val());
                try {
                    window.localStorage.setItem(VOLUME_KEY, String(volumeSlider.val()));
                } catch (e) {
                    // Storage unavailable (private mode): the level still applies to this page.
                }
            });
            applyVolume(readStoredVolume());
            ccBtn.on('click', toggleCaptions);
            fullscreenBtn.on('click', toggleFullscreen);
            speedBtn.on('click', cycleSpeed);
            applySpeed(readStoredSpeed());
            theaterBtn.on('click', function() {
                setTheater(!$(wrapper).hasClass('vt-is-theater'));
            });
            $(document).on('keydown', function(e) {
                if (e.key === 'Escape' && $(wrapper).hasClass('vt-is-theater') &&
                        !document.fullscreenElement && !document.webkitFullscreenElement) {
                    setTheater(false);
                }
            });

            seekSlider.on('input', function() {
                isSeeking = true;
                var clampedPct = clampSeekPercent($(this).val());
                $(this).val(clampedPct);
                seekSlider.css('--vt-progress', clampedPct + '%');
            });
            seekSlider.on('change', function() {
                onSeek();
                isSeeking = false;
            });

            // HTML5 Video Events
            if (video) {
                var disableNativeTracks = function() {
                    if (video.textTracks && video.textTracks.length > 0) {
                        for (var t = 0; t < video.textTracks.length; t++) {
                            video.textTracks[t].mode = 'disabled';
                        }
                    }
                };
                disableNativeTracks();

                video.addEventListener('error', function() {
                    var error = video.error;
                    var errorMsg = "Video Error Code: " + (error ? error.code : 'Unknown');
                    if (error && error.code === 1) {
                        errorMsg += " (ABORTED)";
                    }
                    if (error && error.code === 2) {
                        errorMsg += " (NETWORK)";
                    }
                    if (error && error.code === 3) {
                        errorMsg += " (DECODE)";
                    }
                    if (error && error.code === 4) {
                        errorMsg += " (SRC_NOT_SUPPORTED)";
                    }

                    var errorDiv = $('<div style="position:absolute; top:50%; left:50%; ' +
                        'transform:translate(-50%, -50%); color:white; ' +
                        'background:rgba(255,0,0,0.8); padding:15px; ' +
                        'border-radius:5px; text-align:center; z-index:9999; ' +
                        'font-weight:bold;"></div>');
                    errorDiv.text(errorMsg);
                    $(wrapper).append(errorDiv);
                });

                $(video).on('click', togglePlay);

                video.addEventListener('play', function() {
                    playPauseIcon.removeClass('fa-play').addClass('fa-pause');
                    $(wrapper).removeClass('vt-is-paused');
                });
                video.addEventListener('pause', function() {
                    playPauseIcon.removeClass('fa-pause').addClass('fa-play');
                    $(wrapper).addClass('vt-is-paused');
                });
                video.addEventListener('timeupdate', function() {
                    updateTimeUI(video.currentTime, video.duration);
                    renderActiveCues();
                });
                video.addEventListener('loadedmetadata', function() {
                    seekToStart();
                    video.playbackRate = currentSpeed;
                    updateTimeUI(video.currentTime, video.duration);
                    disableNativeTracks();
                    if (hasCustomTrack && captionsEnabled) {
                        ccBtn.addClass('vt-cc-active');
                    }
                    renderActiveCues();
                });
            }

            // YouTube Event Polling
            if (isYouTube) {
                var youTubeSpeedApplied = false;
                setInterval(function() {
                    if (startAt && window.ytPlayer && window.ytPlayer.getDuration) {
                        seekToStart();
                    }
                    if (window.ytPlayer && window.ytPlayer.getPlayerState) {
                        if (!youTubeSpeedApplied && typeof window.ytPlayer.setPlaybackRate === 'function') {
                            window.ytPlayer.setPlaybackRate(currentSpeed);
                            youTubeSpeedApplied = true;
                        }
                        var state = window.ytPlayer.getPlayerState();
                        if (state === 1) {
                            playPauseIcon.removeClass('fa-play').addClass('fa-pause');
                            $(wrapper).removeClass('vt-is-paused');
                        } else {
                            playPauseIcon.removeClass('fa-pause').addClass('fa-play');
                            $(wrapper).addClass('vt-is-paused');
                        }

                        var ct = window.ytPlayer.getCurrentTime() || 0;
                        var dur = window.ytPlayer.getDuration() || 0;
                        updateTimeUI(ct, dur);
                    }
                }, 300);
            }

            if (video && video.readyState >= 1) {
                seekToStart();
            }

            // Show/hide controls smoothly (Touch & Mouse)
            var controlTimeout;
            var wakeControls = function() {
                $(wrapper).addClass('vt-active-controls');
                clearTimeout(controlTimeout);

                var isPlaying = false;
                if (isYouTube && window.ytPlayer && window.ytPlayer.getPlayerState) {
                    isPlaying = (window.ytPlayer.getPlayerState() === 1);
                } else if (video) {
                    isPlaying = !video.paused;
                }

                if (isPlaying) {
                    controlTimeout = setTimeout(function() {
                        $(wrapper).removeClass('vt-active-controls');
                    }, 3000);
                }
            };

            $(wrapper).on('mousemove touchstart click', wakeControls);

            // Keyboard shortcuts (not while typing in a field, nor with Ctrl/Cmd/Alt):
            // space/k play-pause · ←/→ and j/l ±15 s · ↑/↓ volume · < > speed · m mute · c subtitles
            // t theater · f fullscreen · n copy link to this moment · p picture-in-picture
            var setSpeedAndRemember = function(rate) {
                applySpeed(rate);
                try {
                    window.localStorage.setItem(SPEED_KEY, String(rate));
                } catch (e) {
                    // Storage unavailable: the speed still applies to this page.
                }
            };
            var changeVolume = function(delta) {
                applyVolume(Number(volumeSlider.val()) + delta);
                try {
                    window.localStorage.setItem(VOLUME_KEY, String(volumeSlider.val()));
                } catch (e) {
                    // Storage unavailable: the level still applies to this page.
                }
            };
            var shortcuts = {
                ' ': togglePlay,
                'k': togglePlay,
                'ArrowLeft': function() {
                    skipBy(-SKIP_SECONDS);
                },
                'j': function() {
                    skipBy(-SKIP_SECONDS);
                },
                'ArrowRight': function() {
                    skipBy(SKIP_SECONDS);
                },
                'l': function() {
                    skipBy(SKIP_SECONDS);
                },
                'ArrowUp': function() {
                    changeVolume(0.1);
                },
                'ArrowDown': function() {
                    changeVolume(-0.1);
                },
                '<': function() {
                    setSpeedAndRemember(SPEEDS[Math.max(0, SPEEDS.indexOf(currentSpeed) - 1)]);
                },
                '>': function() {
                    setSpeedAndRemember(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(currentSpeed) + 1)]);
                },
                'm': toggleMute,
                'c': function() {
                    if (ccBtn.length) {
                        toggleCaptions();
                    }
                },
                't': function() {
                    setTheater(!$(wrapper).hasClass('vt-is-theater'));
                },
                'f': toggleFullscreen,
                'n': copyTimeLink,
                'p': togglePictureInPicture
            };
            $(document).on('keydown', function(e) {
                if (e.ctrlKey || e.metaKey || e.altKey || !wrapper) {
                    return;
                }
                var target = e.target;
                var tag = target && target.tagName ? target.tagName.toLowerCase() : '';
                var isRange = tag === 'input' && target.type === 'range';
                if ((tag === 'input' && !isRange) || tag === 'textarea' || tag === 'select' ||
                        (target && target.isContentEditable)) {
                    return;
                }
                var key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
                if (e.key === '<' || e.key === '>') {
                    key = e.key;
                }
                var action = shortcuts[key];
                if (!action) {
                    return;
                }
                e.preventDefault();
                action();
                wakeControls();
            });
            if (video) {
                $(video).on('play', wakeControls);
                $(video).on('pause', wakeControls);
            }

            // Fullscreen change listener to update icon and CSS classes
            var handleFsChange = function() {
                markFullscreenTransition();
                var isFs = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
                if (isFs) {
                    $(wrapper).addClass('vt-is-fullscreen');
                    fullscreenBtn.find('i').removeClass('fa-expand').addClass('fa-compress');
                } else {
                    $(wrapper).removeClass('vt-is-fullscreen');
                    fullscreenBtn.find('i').removeClass('fa-compress').addClass('fa-expand');
                }
            };
            document.addEventListener('fullscreenchange', handleFsChange);
            document.addEventListener('webkitfullscreenchange', handleFsChange);
            document.addEventListener('MSFullscreenChange', handleFsChange);
        }
    };
});
