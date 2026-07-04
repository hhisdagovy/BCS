    (function () {
        const ICONS = [
            // Finance & Trading
            { c:'fas fa-chart-line',       l:'Chart Line'    },{ c:'fas fa-chart-bar',        l:'Chart Bar'     },
            { c:'fas fa-chart-pie',        l:'Chart Pie'     },{ c:'fas fa-chart-area',       l:'Chart Area'    },
            { c:'fas fa-arrow-trend-up',   l:'Trend Up'      },{ c:'fas fa-arrow-trend-down', l:'Trend Down'    },
            { c:'fas fa-coins',            l:'Coins'         },{ c:'fas fa-dollar-sign',      l:'Dollar'        },
            { c:'fas fa-wallet',           l:'Wallet'        },{ c:'fas fa-piggy-bank',       l:'Piggy Bank'    },
            { c:'fas fa-scale-balanced',   l:'Balance'       },{ c:'fas fa-gauge-high',       l:'Gauge'         },
            { c:'fas fa-signal',           l:'Signal'        },{ c:'fas fa-satellite-dish',   l:'Satellite'     },
            { c:'fas fa-water',            l:'Flow'          },{ c:'fas fa-fire',             l:'Hot/Fire'      },
            { c:'fas fa-percent',          l:'Percent'       },{ c:'fas fa-infinity',         l:'Infinity'      },
            { c:'fas fa-gem',              l:'Gem'           },{ c:'fas fa-medal',            l:'Medal'         },
            // Alerts & Comms
            { c:'fas fa-bell',             l:'Bell'          },{ c:'fas fa-bell-slash',       l:'Bell Off'      },
            { c:'fas fa-envelope',         l:'Email'         },{ c:'fas fa-message',          l:'Message'       },
            { c:'fas fa-comment',          l:'Comment'       },{ c:'fas fa-paper-plane',      l:'Send'          },
            { c:'fas fa-at',               l:'At / Email'    },{ c:'fas fa-phone',            l:'Phone'         },
            // AI & Tech
            { c:'fas fa-brain',            l:'Brain/AI'      },{ c:'fas fa-robot',            l:'Robot'         },
            { c:'fas fa-microchip',        l:'Chip'          },{ c:'fas fa-code',             l:'Code'          },
            { c:'fas fa-terminal',         l:'Terminal'      },{ c:'fas fa-database',         l:'Database'      },
            { c:'fas fa-server',           l:'Server'        },{ c:'fas fa-wifi',             l:'Wi-Fi'         },
            { c:'fas fa-network-wired',    l:'Network'       },{ c:'fas fa-satellite',        l:'Satellite 2'   },
            { c:'fas fa-cloud',            l:'Cloud'         },{ c:'fas fa-hard-drive',       l:'Storage'       },
            // Tools
            { c:'fas fa-sliders',          l:'Sliders'       },{ c:'fas fa-flask',            l:'Flask'         },
            { c:'fas fa-crosshairs',       l:'Crosshairs'    },{ c:'fas fa-filter',           l:'Filter'        },
            { c:'fas fa-magnifying-glass', l:'Search'        },{ c:'fas fa-cog',              l:'Settings'      },
            { c:'fas fa-gears',            l:'Gears'         },{ c:'fas fa-wrench',           l:'Wrench'        },
            { c:'fas fa-screwdriver-wrench',l:'Tools'        },{ c:'fas fa-link',             l:'Link'          },
            { c:'fas fa-plug',             l:'Plug'          },{ c:'fas fa-puzzle-piece',     l:'Puzzle'        },
            { c:'fas fa-layer-group',      l:'Layers'        },{ c:'fas fa-table',            l:'Table'         },
            { c:'fas fa-list',             l:'List'          },{ c:'fas fa-tags',             l:'Tags'          },
            // Education & Docs
            { c:'fas fa-graduation-cap',   l:'Education'     },{ c:'fas fa-book',             l:'Book'          },
            { c:'fas fa-book-open',        l:'Book Open'     },{ c:'fas fa-file',             l:'File'          },
            { c:'fas fa-file-lines',       l:'File Text'     },{ c:'fas fa-lightbulb',        l:'Idea'          },
            { c:'fas fa-pen',              l:'Pen'           },{ c:'fas fa-clipboard',        l:'Clipboard'     },
            // Calendar & Time
            { c:'fas fa-calendar',         l:'Calendar'      },{ c:'fas fa-calendar-days',    l:'Cal Days'      },
            { c:'fas fa-calendar-check',   l:'Cal Check'     },{ c:'fas fa-clock',            l:'Clock'         },
            { c:'fas fa-rotate',           l:'Refresh'       },{ c:'fas fa-hourglass-half',   l:'Hourglass'     },
            { c:'fas fa-stopwatch',        l:'Stopwatch'     },{ c:'fas fa-timeline',         l:'Timeline'      },
            // Users & Social
            { c:'fas fa-users',            l:'Users'         },{ c:'fas fa-user',             l:'User'          },
            { c:'fas fa-crown',            l:'Crown'         },{ c:'fas fa-trophy',           l:'Trophy'        },
            { c:'fas fa-star',             l:'Star'          },{ c:'fas fa-heart',            l:'Heart'         },
            { c:'fas fa-thumbs-up',        l:'Like'          },{ c:'fas fa-handshake',        l:'Handshake'     },
            { c:'fas fa-user-group',       l:'Group'         },{ c:'fas fa-people-group',     l:'Community'     },
            // Devices & Platforms
            { c:'fas fa-mobile-screen',    l:'Mobile'        },{ c:'fas fa-desktop',          l:'Desktop'       },
            { c:'fas fa-tablet',           l:'Tablet'        },{ c:'fab fa-apple',            l:'Apple'         },
            { c:'fab fa-android',          l:'Android'       },{ c:'fab fa-discord',          l:'Discord'       },
            { c:'fab fa-telegram',         l:'Telegram'      },{ c:'fab fa-google-play',      l:'Google Play'   },
            // Misc
            { c:'fas fa-shield-halved',    l:'Shield'        },{ c:'fas fa-lock',             l:'Lock'          },
            { c:'fas fa-key',              l:'Key'           },{ c:'fas fa-map',              l:'Map'           },
            { c:'fas fa-road',             l:'Road'          },{ c:'fas fa-rocket',           l:'Rocket'        },
            { c:'fas fa-bolt',             l:'Lightning'     },{ c:'fas fa-flag',             l:'Flag'          },
            { c:'fas fa-bullseye',         l:'Target'        },{ c:'fas fa-eye',              l:'Eye'           },
            { c:'fas fa-wand-magic-sparkles',l:'Magic'       },{ c:'fas fa-chart-simple',     l:'Chart Simple'  },
        ];

        const picker   = document.getElementById('rm-icon-picker');
        const grid     = document.getElementById('rm-icon-grid');
        const search   = document.getElementById('rm-icon-search');
        const noResult = document.getElementById('rm-picker-no-results');
        let _targetInput  = null; // the hidden input being set
        let _targetBtn    = null; // the trigger button to update preview

        function renderGrid(filter) {
            const q = (filter || '').toLowerCase();
            const filtered = q ? ICONS.filter(i => i.l.toLowerCase().includes(q) || i.c.includes(q)) : ICONS;
            noResult.style.display = filtered.length ? 'none' : 'block';
            const current = _targetInput ? _targetInput.value : '';
            grid.innerHTML = filtered.map(i =>
                `<button type="button" class="icon-grid-btn${i.c===current?' selected':''}" title="${i.l}" data-cls="${i.c}">
                    <i class="${i.c}"></i>
                </button>`
            ).join('');
        }

        function openPicker(hiddenInput, triggerBtn) {
            _targetInput = hiddenInput;
            _targetBtn   = triggerBtn;
            search.value = '';
            renderGrid('');
            picker.classList.add('open');

            // Position below the trigger button (fixed = viewport-relative, no scrollY)
            const rect = triggerBtn.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom;
            if (spaceBelow >= 320) {
                picker.style.top = (rect.bottom + 4) + 'px';
            } else {
                picker.style.top = Math.max(8, rect.top - 320) + 'px';
            }
            const left = Math.min(rect.left, window.innerWidth - 330);
            picker.style.left = Math.max(8, left) + 'px';
            search.focus();
        }

        window.openIconPicker = openPicker;

        grid.addEventListener('click', function(e) {
            const btn = e.target.closest('.icon-grid-btn');
            if (!btn) return;
            e.stopPropagation();
            const cls = btn.dataset.cls;
            if (_targetInput) _targetInput.value = cls;
            if (_targetBtn) {
                _targetBtn.querySelector('i').className = cls;
                _targetBtn.querySelector('span').textContent = btn.getAttribute('title');
            }
            picker.classList.remove('open');
        });

        search.addEventListener('input', function() { renderGrid(this.value); });

        document.addEventListener('click', function(e) {
            if (!picker.classList.contains('open')) return;
            if (!picker.contains(e.target) && e.target !== _targetBtn && !_targetBtn?.contains(e.target)) {
                picker.classList.remove('open');
            }
        }, true);

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') picker.classList.remove('open');
        });
    })();
