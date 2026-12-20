// iPhone scroll-turn walkthrough, v5 from Echo's prototype
// (~/workspace/video-projects/41bd2f6c-.../scroll-prototype), wired into
// the homepage journey section for Hamza's verdict. One WebGL canvas holds
// the hand mesh and the screen video texture. The sticky deck pins the
// section while the cached document mapping keeps running, so the phone
// finishes turning while it is pinned in view, and scrolling back up runs
// the same mapping in reverse.
(function () {
"use strict";
const WT_BASE = new URL("../../animations/iphone-scroll/", document.currentScript.src).href;
if (!document.getElementById("wt-panel")) return;
/* Scroll-driven turn, v5. The corner and smoothness work is documented
   where it lives, in build-mesh.py and below; what follows is v4\x27s note on
   the architecture, still accurate.

   V4: Everything the visitor sees of the phone is one
   WebGL canvas now.

   V3 split the phone across two compositing worlds: a WebGL mesh for the
   hand, and the walkthrough as a DOM <video> inside a 540x1170 div with
   overflow hidden, an 80px border radius and three inset box-shadows,
   re-transformed with a fresh matrix3d on every scroll frame, inside a
   scaled ancestor that was itself being transformed. That is the exact
   combination iOS Safari handles badly, because a clipped, shadowed video
   layer under a changing 3D transform has to be re-rasterised rather than
   just moved, and Safari shows stale or blank tiles while it catches up.
   Hamza called it "the frames not properly loading due to the tilting".

   Here the video is a texture on the screen quad in the same canvas as the
   mesh. The corner radius, glass edge and travelling reflection are
   fragment-shader maths, so a scroll frame costs two draw calls and no
   rasterisation at all. If the video texture ever fails, the DOM layer
   comes back as a fallback, and no-WebGL still gets the front plate with
   the video mapped onto it.

   The hand morphs between the angled photo and its front edit, same hand
   throughout. The phone gets a real middle keyframe (a generated plate
   whose titanium face measured halfway between the two), weighted per
   landmark so it only ever supplies the phone and a little contact shading.
   build-mesh.py documents the landmarks and refuses to write a mesh that
   folds anywhere in the turn. */
const MESH = /*MESH*/{"angled": [[396.2, 287.1], [484.0, 298.4], [571.8, 309.6], [792.5, 585.7], [809.1, 708.2], [825.6, 830.6], [842.2, 953.0], [858.8, 1075.5], [875.3, 1197.9], [891.9, 1320.3], [908.5, 1442.8], [925.1, 1565.2], [765.1, 1835.4], [673.8, 1843.8], [582.5, 1852.2], [358.0, 1596.9], [343.3, 1464.4], [328.5, 1331.8], [313.8, 1199.2], [299.0, 1066.7], [284.3, 934.1], [269.5, 801.6], [254.8, 669.0], [240.0, 536.4], [228.5, 433.1], [223.7, 363.1], [228.4, 326.5], [240.3, 301.0], [259.6, 284.6], [287.8, 277.0], [342.5, 280.3], [773.3, 443.6], [765.9, 406.6], [755.3, 379.7], [741.0, 357.8], [723.1, 340.9], [701.7, 329.2], [672.8, 322.5], [931.4, 1612.4], [945.7, 1735.3], [943.2, 1770.9], [933.6, 1794.2], [916.2, 1810.4], [886.8, 1821.5], [779.9, 1834.0], [365.5, 1664.4], [381.1, 1780.0], [393.3, 1816.6], [410.0, 1839.7], [433.1, 1853.6], [467.0, 1859.8], [569.1, 1853.4], [390.4, 273.3], [482.4, 285.1], [574.4, 296.8], [804.6, 578.1], [821.4, 702.4], [838.2, 826.8], [855.1, 951.1], [871.9, 1075.5], [888.7, 1199.9], [905.6, 1324.2], [922.4, 1448.6], [939.2, 1572.9], [770.9, 1847.9], [675.4, 1856.7], [579.9, 1865.5], [346.0, 1606.1], [330.9, 1471.1], [315.9, 1336.2], [300.9, 1201.2], [285.9, 1066.2], [270.9, 931.3], [255.9, 796.3], [240.9, 661.4], [225.8, 526.4], [215.3, 431.4], [210.1, 355.9], [215.4, 316.5], [228.5, 289.1], [249.8, 271.5], [280.9, 263.3], [341.0, 267.0], [786.6, 445.3], [778.3, 403.8], [766.2, 373.6], [749.7, 349.0], [729.1, 330.0], [704.4, 316.8], [671.0, 309.2], [944.4, 1611.2], [959.5, 1741.8], [956.8, 1779.6], [946.5, 1804.5], [927.8, 1821.7], [896.2, 1833.5], [781.6, 1846.9], [352.6, 1665.5], [369.1, 1788.5], [382.2, 1827.4], [400.1, 1851.8], [424.8, 1866.7], [461.1, 1873.2], [570.6, 1866.4], [580, 1070], [500, 680], [660, 1460], [385.1, 263.5], [480.8, 275.8], [576.5, 288.0], [815.1, 574.1], [832.2, 700.3], [849.3, 826.6], [866.4, 952.8], [883.5, 1079.0], [900.6, 1205.3], [917.6, 1331.5], [934.7, 1457.7], [951.8, 1584.0], [776.1, 1863.5], [676.9, 1872.6], [577.6, 1881.8], [797.9, 446.7], [788.9, 402.1], [775.5, 369.6], [757.3, 343.1], [734.5, 322.6], [707.0, 308.3], [669.8, 299.9], [955.4, 1610.2], [971.6, 1750.3], [968.9, 1790.9], [958.0, 1817.5], [938.2, 1835.9], [904.9, 1848.5], [783.8, 1862.8], [294.7, 1720.6], [280.1, 1589.7], [265.6, 1458.9], [251.0, 1328.0], [236.5, 1197.1], [221.9, 1066.2], [207.3, 935.4], [192.8, 804.5], [178.2, 673.6], [163.7, 542.8], [149.1, 411.9], [334.0, 1786.0], [319.4, 1655.2], [304.9, 1524.3], [290.3, 1393.4], [279.4, 1295.3], [268.5, 1197.1], [257.5, 1099.0], [246.6, 1000.8], [239.3, 935.4], [232.1, 869.9], [224.8, 804.5], [217.5, 739.1], [210.2, 673.6], [202.9, 608.2], [195.7, 542.8], [188.4, 477.3], [181.1, 411.9], [148, 380], [152, 335], [180, 302], [220, 274], [280, 254], [305, 1740], [315, 1810], [355, 1868], [430, 1888], [140, 640], [96, 720], [120, 820], [175, 900], [125, 960], [62, 1055], [155, 1050], [145, 1185], [215, 1150], [92, 1225], [28, 1325], [188, 1362], [155, 1470], [240, 1450], [98, 1540], [52, 1625], [218, 1628], [185, 1745], [265, 1720], [105, 930], [60, 1210], [70, 1500], [905, 900], [955, 975], [1062, 1175], [985, 1290], [1040, 1400], [925, 1180], [1005, 1620], [1000, 1880], [760, 2010], [540, 2080], [360, 1980], [300, 1880], [900, 2180], [640, 2240], [620, 1920], [0, 0], [370, 0], [750, 0], [1120, 0], [1120, 450], [1120, 900], [1120, 1250], [1120, 1600], [1120, 1950], [1120, 2240], [0, 450], [0, 900], [0, 1500], [0, 1950], [0, 2240], [250, 2240], [950, 2240], [560, 120], [120, 160], [1000, 300], [90, 2050]], "mid": [[410.7, 357.9], [493.9, 363.6], [577.1, 369.2], [780.6, 621.0], [793.5, 737.3], [806.5, 853.6], [819.5, 970.0], [832.4, 1086.3], [845.4, 1202.6], [858.3, 1319.0], [871.3, 1435.3], [884.3, 1551.6], [723.6, 1802.9], [635.5, 1808.3], [547.3, 1813.7], [338.5, 1573.8], [328.1, 1451.7], [317.7, 1329.7], [307.3, 1207.6], [296.9, 1085.6], [286.5, 963.5], [276.1, 841.5], [265.7, 719.4], [255.3, 597.4], [242.7, 449.8], [242.7, 415.7], [249.3, 391.7], [261.8, 373.3], [279.9, 360.5], [303.8, 353.5], [337.9, 353.0], [766.6, 495.8], [759.9, 456.0], [749.9, 428.6], [736.0, 407.1], [718.4, 391.0], [696.8, 380.4], [666.1, 375.3], [897.7, 1672.0], [899.4, 1712.8], [894.3, 1741.4], [883.3, 1764.1], [866.5, 1781.1], [843.7, 1792.2], [809.5, 1797.6], [350.2, 1710.2], [356.4, 1748.0], [367.6, 1774.6], [384.0, 1795.2], [405.2, 1809.6], [431.3, 1817.6], [466.9, 1818.7], [405.2, 344.5], [492.6, 350.4], [580.0, 356.4], [792.8, 612.9], [805.9, 731.2], [819.1, 849.6], [832.3, 967.9], [845.5, 1086.2], [858.7, 1204.6], [871.9, 1322.9], [885.1, 1441.3], [898.2, 1559.6], [729.1, 1815.6], [636.8, 1821.2], [544.4, 1826.9], [326.3, 1582.8], [315.7, 1458.5], [305.1, 1334.1], [294.5, 1209.8], [283.9, 1085.5], [273.2, 961.1], [262.6, 836.8], [252.0, 712.4], [241.4, 588.1], [229.6, 448.9], [229.6, 410.5], [237.0, 383.5], [251.1, 362.8], [271.5, 348.4], [298.4, 340.5], [336.8, 339.9], [779.8, 496.7], [772.2, 452.3], [760.8, 421.8], [745.0, 397.8], [724.8, 379.7], [700.0, 367.9], [664.6, 362.1], [910.7, 1671.2], [912.6, 1716.5], [906.7, 1748.1], [894.2, 1773.3], [875.2, 1792.2], [849.5, 1804.5], [810.9, 1810.5], [337.2, 1711.0], [344.1, 1753.0], [356.7, 1782.7], [375.0, 1805.5], [398.8, 1821.6], [428.1, 1830.5], [468.0, 1831.6], [575, 1080], [510, 700], [640, 1470], [400.2, 335.1], [491.2, 341.3], [582.3, 347.5], [803.4, 608.5], [816.8, 728.8], [830.2, 849.1], [843.6, 969.4], [857.0, 1089.7], [870.4, 1210.0], [883.8, 1330.3], [897.2, 1450.6], [910.6, 1570.9], [733.9, 1831.3], [637.8, 1837.2], [541.7, 1843.1], [791.0, 497.5], [782.7, 449.9], [770.2, 417.2], [752.7, 391.4], [730.3, 372.1], [702.9, 359.4], [663.6, 353.0], [921.7, 1670.5], [923.9, 1721.2], [917.6, 1756.7], [903.9, 1784.8], [883.1, 1806.0], [855.0, 1819.8], [812.7, 1826.5], [292.2, 1688.3], [282.0, 1567.7], [271.7, 1447.2], [261.4, 1326.6], [251.1, 1206.0], [240.9, 1085.5], [230.6, 964.9], [220.3, 844.3], [210.0, 723.7], [199.7, 603.2], [189.4, 482.6], [318.4, 1748.6], [308.1, 1628.0], [297.8, 1507.4], [287.6, 1386.9], [279.8, 1296.4], [272.1, 1206.0], [264.4, 1115.6], [256.7, 1025.2], [251.6, 964.9], [246.4, 904.6], [241.3, 844.3], [236.1, 784.0], [231.0, 723.7], [225.9, 663.5], [220.7, 603.2], [215.6, 542.9], [210.4, 482.6], [186, 440], [195, 400], [220, 368], [260, 342], [320, 332], [292, 1740], [302, 1805], [338, 1842], [405, 1852], [165, 700], [120, 760], [155, 850], [195, 910], [150, 985], [95, 1075], [175, 1080], [160, 1190], [225, 1160], [110, 1235], [45, 1330], [185, 1370], [160, 1460], [245, 1455], [120, 1500], [70, 1600], [235, 1600], [190, 1700], [265, 1715], [125, 945], [75, 1210], [85, 1475], [860, 925], [910, 990], [1030, 1200], [955, 1300], [1025, 1410], [895, 1185], [990, 1620], [985, 1880], [720, 2000], [510, 2060], [330, 1950], [270, 1880], [890, 2180], [625, 2240], [600, 1920], [0, 0], [370, 0], [750, 0], [1120, 0], [1120, 450], [1120, 900], [1120, 1250], [1120, 1600], [1120, 1950], [1120, 2240], [0, 450], [0, 900], [0, 1500], [0, 1950], [0, 2240], [250, 2240], [950, 2240], [560, 135], [120, 175], [1000, 300], [90, 2035]], "front": [[456.3, 349.7], [553.7, 350.0], [651.1, 350.2], [860.7, 601.3], [862.0, 722.8], [863.3, 844.3], [864.6, 965.9], [865.8, 1087.4], [867.1, 1208.9], [868.4, 1330.4], [869.7, 1452.0], [871.0, 1573.5], [660.6, 1825.4], [560.3, 1826.2], [460.0, 1826.9], [247.3, 1576.9], [247.5, 1454.9], [247.7, 1332.8], [247.9, 1210.8], [248.1, 1088.7], [248.3, 966.7], [248.5, 844.6], [248.7, 722.6], [248.9, 600.5], [249.1, 485.3], [252.1, 435.8], [261.1, 404.3], [275.8, 380.3], [296.3, 363.1], [323.3, 352.8], [365.5, 349.4], [859.2, 459.8], [855.8, 424.1], [846.6, 398.3], [831.8, 377.9], [811.7, 362.9], [786.4, 353.7], [751.4, 350.5], [872.5, 1709.9], [869.7, 1746.0], [860.6, 1773.2], [845.7, 1795.0], [825.3, 1811.1], [799.6, 1821.1], [765.4, 1824.7], [247.1, 1702.6], [250.5, 1746.5], [260.8, 1775.9], [277.7, 1798.4], [301.2, 1814.7], [331.6, 1824.4], [377.1, 1827.5], [452.1, 336.6], [553.6, 336.9], [655.1, 337.3], [873.6, 592.7], [874.9, 716.4], [876.2, 840.0], [877.5, 963.7], [878.8, 1087.3], [880.2, 1211.0], [881.5, 1334.7], [882.8, 1458.3], [884.1, 1582.0], [664.8, 1838.4], [560.3, 1839.2], [455.9, 1839.9], [234.3, 1585.6], [234.5, 1461.4], [234.7, 1337.2], [234.9, 1213.0], [235.1, 1088.8], [235.3, 964.5], [235.5, 840.3], [235.7, 716.1], [235.9, 591.9], [236.1, 485.3], [239.5, 431.1], [249.4, 396.5], [265.8, 370.2], [288.6, 351.4], [318.6, 340.1], [365.5, 336.4], [872.2, 459.8], [868.4, 419.9], [858.1, 391.0], [841.4, 368.2], [818.9, 351.4], [790.5, 341.1], [751.3, 337.5], [885.5, 1709.8], [882.4, 1750.0], [872.2, 1780.3], [855.5, 1804.6], [832.6, 1822.6], [803.9, 1833.7], [765.5, 1837.7], [234.1, 1702.7], [237.9, 1751.2], [249.2, 1783.5], [267.8, 1808.4], [293.6, 1826.4], [327.1, 1837.1], [377.1, 1840.5], [558, 1088], [558, 700], [558, 1480], [447.9, 327.6], [553.1, 327.9], [658.3, 328.3], [884.6, 588.0], [885.9, 713.7], [887.2, 839.4], [888.6, 965.1], [889.9, 1090.8], [891.2, 1216.5], [892.6, 1342.3], [893.9, 1468.0], [895.2, 1593.7], [668.1, 1854.4], [559.9, 1855.2], [451.7, 1855.9], [883.2, 459.8], [879.1, 417.0], [867.8, 386.0], [849.6, 361.4], [825.0, 343.4], [794.0, 332.4], [751.2, 328.5], [896.5, 1709.7], [893.1, 1755.0], [882.1, 1789.1], [863.8, 1816.4], [838.8, 1836.7], [807.5, 1849.2], [765.7, 1853.7], [222.1, 1691.0], [222.3, 1570.5], [222.5, 1450.1], [222.7, 1329.6], [222.9, 1209.2], [223.1, 1088.8], [223.3, 968.3], [223.5, 847.9], [223.7, 727.4], [223.9, 607.0], [224.1, 486.5], [228.0, 1751.2], [228.2, 1630.7], [228.4, 1510.3], [228.6, 1389.8], [228.8, 1299.5], [228.9, 1209.2], [229.1, 1118.9], [229.2, 1028.5], [229.3, 968.3], [229.4, 908.1], [229.5, 847.9], [229.6, 787.7], [229.7, 727.4], [229.8, 667.2], [229.9, 607.0], [230.0, 546.8], [230.1, 486.5], [224, 440], [232, 400], [258, 360], [300, 336], [360, 327], [222, 1740], [232, 1805], [270, 1846], [345, 1856], [180, 685], [142, 760], [160, 840], [195, 900], [140, 965], [86, 1065], [152, 1062], [152, 1175], [200, 1145], [108, 1228], [48, 1325], [148, 1362], [152, 1455], [205, 1440], [98, 1505], [44, 1585], [152, 1598], [165, 1695], [205, 1700], [130, 930], [80, 1205], [75, 1465], [938, 918], [972, 1000], [1068, 1215], [972, 1305], [1045, 1420], [930, 1190], [985, 1620], [970, 1880], [685, 2000], [480, 2050], [300, 1920], [226, 1870], [880, 2180], [610, 2240], [560, 1910], [0, 0], [370, 0], [750, 0], [1120, 0], [1120, 450], [1120, 900], [1120, 1250], [1120, 1600], [1120, 1950], [1120, 2240], [0, 450], [0, 900], [0, 1500], [0, 1950], [0, 2240], [250, 2240], [950, 2240], [560, 140], [120, 180], [1000, 300], [90, 2020]], "extra": [[1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [1.0, 0, 0, 0.0], [0.35, -10, -4, 0.05], [0.2, -13, 0, 0.06], [0.25, -10, 3, 0.06], [0.3, -6, 2, 0.04], [0.3, -11, -3, 0.05], [0.15, -14, 0, 0.07], [0.3, -9, 0, 0.05], [0.25, -10, 4, 0.06], [0.35, -5, 2, 0.03], [0.25, -11, -3, 0.05], [0.1, -14, 0, 0.07], [0.3, -8, 0, 0.05], [0.25, -10, 4, 0.06], [0.35, -5, 2, 0.03], [0.25, -11, -3, 0.05], [0.1, -13, 0, 0.07], [0.3, -8, 0, 0.05], [0.2, -9, 5, 0.06], [0.3, -5, 3, 0.03], [0, -12, 0, 0.06], [0, -13, 0, 0.07], [0, -12, 0, 0.07], [0.35, 7, -4, 0.04], [0.2, 10, -2, 0.05], [0.05, 12, 0, 0.06], [0.15, 9, 2, 0.05], [0.05, 11, 3, 0.06], [0.3, 6, 0, 0.03], [0, 9, 5, 0.06], [0, 7, 7, 0.06], [0, 2, 9, 0.07], [0, -2, 9, 0.07], [0, -6, 7, 0.06], [0.1, -6, 5, 0.05], [0, 3, 4, 0.06], [0, 0, 0, 0.05], [0, 0, 8, 0.07], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0], [0.0, 0, 0, 0.0]], "triangles": [[228, 220, 210], [211, 228, 210], [220, 174, 221], [218, 202, 217], [230, 225, 224], [225, 230, 205], [20, 105, 104], [111, 214, 215], [212, 227, 211], [214, 229, 213], [229, 212, 213], [173, 174, 220], [228, 165, 220], [225, 204, 208], [204, 225, 205], [207, 202, 218], [223, 222, 188], [223, 230, 224], [105, 3, 4], [165, 164, 220], [174, 175, 221], [172, 204, 205], [8, 106, 104], [10, 11, 106], [207, 226, 208], [204, 203, 208], [203, 207, 208], [207, 203, 202], [117, 201, 118], [117, 11, 10], [190, 223, 188], [183, 222, 221], [193, 183, 221], [178, 193, 221], [222, 187, 188], [56, 111, 4], [3, 56, 4], [56, 3, 111], [3, 55, 111], [128, 227, 212], [127, 128, 212], [229, 126, 212], [126, 127, 212], [77, 164, 165], [166, 165, 228], [216, 197, 215], [197, 196, 215], [198, 197, 216], [196, 195, 215], [195, 196, 113], [8, 60, 115], [196, 114, 113], [9, 8, 115], [9, 10, 106], [8, 9, 106], [209, 203, 204], [199, 216, 217], [199, 198, 216], [201, 199, 217], [117, 199, 201], [63, 117, 118], [117, 63, 11], [171, 172, 205], [223, 206, 230], [190, 206, 223], [230, 206, 205], [206, 171, 205], [192, 178, 221], [175, 192, 221], [192, 175, 176], [189, 190, 188], [187, 189, 188], [183, 194, 222], [194, 187, 222], [111, 110, 214], [55, 110, 111], [109, 108, 227], [128, 109, 227], [31, 55, 3], [31, 3, 105], [74, 160, 22], [30, 24, 25], [162, 24, 75], [175, 143, 176], [143, 156, 176], [108, 107, 227], [227, 107, 211], [168, 228, 211], [107, 168, 211], [112, 111, 215], [195, 112, 215], [111, 112, 4], [6, 58, 113], [58, 195, 113], [7, 6, 113], [6, 7, 104], [7, 8, 104], [7, 114, 8], [197, 200, 196], [200, 114, 196], [200, 198, 115], [200, 197, 198], [60, 200, 115], [200, 60, 8], [114, 200, 8], [198, 61, 115], [61, 9, 115], [121, 209, 204], [11, 38, 106], [38, 63, 118], [63, 38, 11], [171, 101, 172], [178, 180, 193], [179, 180, 178], [19, 20, 104], [189, 191, 190], [15, 106, 45], [15, 16, 106], [138, 16, 68], [185, 189, 187], [194, 185, 187], [109, 54, 108], [83, 110, 55], [31, 83, 55], [145, 160, 173], [145, 162, 75], [145, 173, 220], [160, 23, 22], [23, 105, 22], [24, 23, 75], [0, 24, 30], [0, 23, 24], [105, 0, 1], [23, 0, 105], [164, 146, 220], [146, 145, 220], [145, 146, 162], [78, 77, 165], [166, 78, 165], [78, 166, 79], [27, 78, 79], [158, 175, 174], [158, 143, 175], [156, 21, 20], [21, 105, 20], [105, 21, 22], [21, 158, 22], [158, 21, 73], [157, 156, 143], [157, 158, 73], [158, 157, 143], [21, 157, 73], [157, 21, 156], [168, 167, 228], [167, 166, 228], [166, 167, 79], [29, 168, 30], [29, 30, 25], [82, 107, 30], [168, 82, 30], [82, 168, 107], [5, 105, 4], [105, 5, 104], [5, 6, 104], [5, 58, 6], [5, 112, 195], [58, 5, 195], [114, 59, 113], [59, 7, 113], [7, 59, 114], [199, 116, 198], [116, 61, 198], [116, 199, 117], [9, 116, 10], [61, 116, 9], [172, 103, 204], [103, 121, 204], [121, 66, 209], [103, 66, 121], [201, 129, 118], [182, 183, 193], [180, 182, 193], [192, 177, 178], [177, 179, 178], [177, 192, 176], [179, 181, 180], [71, 19, 153], [148, 191, 189], [148, 136, 191], [191, 169, 190], [136, 169, 191], [169, 46, 98], [149, 138, 68], [138, 149, 186], [149, 185, 186], [16, 149, 68], [15, 149, 16], [2, 105, 1], [2, 31, 105], [110, 122, 214], [83, 122, 110], [122, 229, 214], [126, 87, 127], [86, 87, 126], [145, 161, 160], [161, 23, 160], [161, 145, 75], [23, 161, 75], [107, 52, 30], [52, 0, 30], [52, 107, 108], [0, 52, 108], [0, 53, 1], [53, 0, 108], [54, 53, 108], [53, 2, 1], [2, 53, 54], [162, 76, 24], [24, 76, 25], [77, 26, 25], [78, 26, 77], [26, 78, 27], [26, 29, 25], [29, 26, 27], [159, 160, 74], [159, 74, 22], [158, 159, 22], [28, 29, 27], [81, 167, 168], [29, 81, 168], [28, 81, 29], [112, 57, 4], [57, 5, 4], [5, 57, 112], [62, 117, 10], [116, 62, 10], [62, 116, 117], [106, 14, 45], [90, 38, 118], [129, 90, 118], [209, 119, 203], [203, 134, 202], [100, 101, 171], [99, 100, 171], [47, 50, 49], [50, 47, 46], [46, 47, 98], [47, 99, 98], [99, 170, 98], [206, 170, 171], [170, 99, 171], [170, 206, 190], [169, 170, 190], [138, 150, 16], [150, 138, 186], [140, 182, 180], [140, 151, 182], [181, 140, 180], [18, 19, 104], [19, 18, 153], [142, 177, 176], [156, 142, 176], [181, 141, 153], [141, 181, 179], [141, 71, 153], [97, 148, 45], [97, 136, 148], [97, 169, 136], [46, 97, 45], [169, 97, 46], [67, 15, 45], [148, 67, 45], [185, 137, 189], [149, 137, 185], [137, 148, 189], [137, 67, 148], [137, 149, 15], [67, 137, 15], [2, 37, 31], [37, 32, 31], [37, 2, 54], [84, 83, 31], [32, 84, 31], [146, 163, 162], [163, 76, 162], [163, 146, 164], [77, 163, 164], [163, 77, 25], [76, 163, 25], [160, 144, 173], [159, 144, 160], [173, 144, 174], [144, 158, 174], [144, 159, 158], [81, 80, 167], [80, 81, 28], [167, 80, 79], [80, 27, 79], [80, 28, 27], [102, 103, 172], [102, 50, 103], [101, 102, 172], [102, 101, 49], [50, 102, 49], [50, 51, 103], [51, 66, 103], [51, 14, 66], [14, 51, 45], [51, 46, 45], [51, 50, 46], [13, 14, 106], [119, 135, 203], [135, 134, 203], [48, 100, 99], [47, 48, 99], [48, 47, 49], [101, 48, 49], [100, 48, 101], [147, 169, 98], [170, 147, 98], [147, 170, 169], [150, 17, 16], [16, 17, 106], [18, 17, 151], [106, 17, 104], [17, 18, 104], [185, 184, 186], [184, 150, 186], [184, 194, 183], [184, 185, 194], [182, 184, 183], [70, 18, 151], [72, 156, 20], [177, 154, 179], [142, 154, 177], [154, 141, 179], [141, 154, 71], [154, 72, 20], [19, 154, 20], [71, 154, 19], [89, 128, 127], [89, 37, 54], [89, 109, 128], [89, 54, 109], [122, 123, 229], [123, 122, 83], [84, 123, 83], [33, 84, 32], [33, 36, 34], [37, 33, 32], [36, 33, 37], [120, 119, 209], [66, 120, 209], [14, 120, 66], [12, 13, 106], [38, 12, 106], [44, 12, 38], [39, 44, 38], [90, 39, 38], [39, 90, 129], [39, 43, 44], [43, 39, 40], [17, 69, 151], [69, 17, 150], [140, 152, 151], [152, 70, 151], [152, 140, 181], [152, 181, 153], [18, 152, 153], [70, 152, 18], [155, 142, 156], [72, 155, 156], [155, 154, 142], [154, 155, 72], [36, 35, 34], [35, 36, 87], [35, 86, 34], [86, 35, 87], [88, 36, 37], [89, 88, 37], [88, 89, 127], [87, 88, 127], [36, 88, 87], [125, 126, 229], [125, 86, 126], [124, 123, 84], [123, 124, 229], [124, 125, 229], [64, 12, 44], [120, 64, 119], [12, 64, 120], [12, 65, 13], [65, 12, 120], [13, 65, 14], [65, 120, 14], [130, 129, 201], [202, 130, 217], [130, 201, 217], [43, 96, 44], [96, 135, 119], [96, 64, 44], [64, 96, 119], [134, 133, 202], [133, 132, 202], [184, 139, 150], [139, 69, 150], [69, 139, 151], [151, 139, 182], [139, 184, 182], [33, 85, 84], [85, 124, 84], [86, 85, 34], [85, 33, 34], [125, 85, 86], [124, 85, 125], [91, 39, 129], [130, 91, 129], [39, 91, 40], [132, 131, 202], [131, 130, 202], [94, 133, 134], [133, 94, 132], [131, 92, 130], [91, 92, 40], [92, 91, 130], [95, 94, 134], [135, 95, 134], [96, 95, 135], [95, 96, 43], [42, 43, 40], [42, 95, 43], [95, 42, 94], [42, 41, 94], [41, 42, 40], [92, 41, 40], [94, 93, 132], [41, 93, 94], [93, 131, 132], [93, 92, 131], [93, 41, 92], [226, 218, 219], [226, 207, 218]], "screenAngled": [[209.6, 263.3], [758.4, 333.4], [959.2, 1817.5], [388.4, 1870.1]], "screenFront": [[249.3, 349.0], [858.0, 350.9], [873.7, 1823.9], [246.9, 1828.4]], "curvesAngled": [[123.6, 132.2, 3.09], [90.2, 92.3, 2.44], [179.6, 151.4, 5.2], [162.4, 142.5, 4.82]], "curvesFront": [[102.7, 110.7, 2.67], [94.9, 88.8, 2.42], [93.7, 88.2, 2.35], [111.8, 96.9, 2.57]]}/*/MESH*/;
const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const phone=$("wt-phone"), canvas=$("wt-hand"), glow=$("wt-glow"), shadow=$("wt-shadow"), video=$("wt-video");
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const stats = window.__v4 = {mode:"boot", draws:0, uploads:0, canvas:[0,0], dpr:devicePixelRatio||1};

/* Scroll progress to turn geometry. A real rotation recovers width faster
   than a straight line does (width follows the cosine of the angle), but
   the full cosine makes the turn feel front-loaded under a finger, so the
   mapping takes a little under half of it. */
const THETA=0.52;
const turnQ = p => lerp(p, (Math.cos(THETA*(1-p))-Math.cos(THETA))/(1-Math.cos(THETA)), 0.45);
/* The small settle: the phone lifts and grows a touch as it faces you.
   V3 did this with a CSS transform on an ancestor of the video, which was
   part of the re-raster problem. Now it's a uniform, applied to the mesh
   in the shader and to the screen corners here, so they can't disagree. */
function viewFor(p){ return {s:lerp(.992,1.008,p), y:lerp(16,0,p)}; }
function applyView([x,y],v){
  return [(x-560)*v.s+560, (y-1299)*v.s+1299+v.y];
}
function screenQuad(q,p){
  const v=viewFor(p);
  return MESH.screenAngled.map((a,i)=>{
    const f=MESH.screenFront[i];
    return applyView([lerp(a[0],f[0],q), lerp(a[1],f[1],q)], v);});
}

/* ---------- homography ---------- */
function solve(A,b){
  const n=b.length;
  for(let i=0;i<n;i++){
    let p=i; for(let r=i+1;r<n;r++) if(Math.abs(A[r][i])>Math.abs(A[p][i])) p=r;
    [A[i],A[p]]=[A[p],A[i]]; [b[i],b[p]]=[b[p],b[i]];
    for(let r=0;r<n;r++){ if(r===i) continue; const f=A[r][i]/A[i][i];
      for(let c=i;c<n;c++) A[r][c]-=f*A[i][c]; b[r]-=f*b[i]; }
  }
  return b.map((v,i)=>v/A[i][i]);
}
function homography(w,h,q){
  const src=[[0,0],[w,0],[w,h],[0,h]], A=[], b=[];
  src.forEach(([x,y],i)=>{ const [u,v]=q[i];
    A.push([x,y,1,0,0,0,-u*x,-u*y]); b.push(u);
    A.push([0,0,0,x,y,1,-v*x,-v*y]); b.push(v); });
  return solve(A,b);   // [a,c,e, d,f,g, i,j] with h33 = 1
}
function matrix3dFor(w,h,q){
  const [a,c,e,d,f,g,i,j]=homography(w,h,q);
  const m=[a,d,0,i, c,f,0,j, 0,0,1,0, e,g,0,1];
  return `matrix3d(${m.map(v=>+v.toFixed(8)).join(",")})`;
}

/* ---------- WebGL ---------- */
let gl=null, mesh=null, quad=null, texturesReady=false, screenMode="gl";
let videoDirty=false, videoLive=false, lastVideoTime=-1;
let wcTick=null, wcActive=false, wcPendingFrame=null, wcTexCanvas=null;

function compile(vs,fs){
  const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);
    if(!gl.getShaderParameter(x,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x};
  const pr=gl.createProgram();
  gl.attachShader(pr,sh(gl.VERTEX_SHADER,vs)); gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  return pr;
}
function buffer(data,usage){
  const b=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),usage||gl.STATIC_DRAW); return b;
}
const attribLocs=new Map();
function attrib(pr,name,buf,size){
  // Locations don't change after linking, and looking them up five times
  // a frame is exactly the kind of small main-thread work that adds up to
  // a dropped frame on a phone that's also decoding video.
  let byName=attribLocs.get(pr);
  if(!byName){ byName={}; attribLocs.set(pr,byName); }
  const l=name in byName ? byName[name] : (byName[name]=gl.getAttribLocation(pr,name));
  if(l<0) return;
  gl.bindBuffer(gl.ARRAY_BUFFER,buf); gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l,size,gl.FLOAT,false,0,0);
}
function makeTexture(unit,mips){
  const t=gl.createTexture(); gl.activeTexture(gl.TEXTURE0+unit);
  gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,
                   mips?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
  const ext=gl.getExtension("EXT_texture_filter_anisotropic");
  if(ext&&mips) gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,
                                 Math.min(8,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  return t;
}

function initGL(){
  gl = canvas.getContext("webgl2",{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true})
    || canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true});
  if(!gl) return false;
  stats.webgl = (typeof WebGL2RenderingContext!=="undefined" && gl instanceof WebGL2RenderingContext) ? 2 : 1;
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);

  /* Mesh. Crossfades are much narrower than v3's: v3 faded the hand from
     p=0.42 to 0.94, so for half the turn both photos showed at once and a
     max() alpha kept the union of the two silhouettes, which is the fat
     double edge you could catch on the left. The hand now crosses in about
     a quarter of the turn with plain premultiplied blending, and the phone
     goes angled -> mid -> front, so no single fade has far to travel. */
  const meshPr=compile(
    `attribute vec2 aA; attribute vec2 aM; attribute vec2 aF; attribute vec4 aX;
     uniform mediump float uQ; uniform float uS; uniform float uY;
     varying vec2 vA; varying vec2 vM; varying vec2 vF; varying float vW;
     void main(){
       float qv=clamp(uQ*(1.+aX.w)-aX.w, 0., 1.);
       vec2 p=mix(aA,aF,qv) + aX.yz*sin(3.14159265*qv);
       p=vec2((p.x-560.)*uS+560., (p.y-1299.)*uS+1299.+uY);
       vA=aA/vec2(1120.,2240.); vM=aM/vec2(1120.,2240.); vF=aF/vec2(1120.,2240.);
       vW=aX.x;
       gl_Position=vec4(p.x/560.-1., 1.-p.y/1120., 0., 1.); }`,
    `precision mediump float;
     varying vec2 vA; varying vec2 vM; varying vec2 vF; varying float vW;
     uniform sampler2D uAngled; uniform sampler2D uMid; uniform sampler2D uFront;
     uniform float uQ;
     void main(){
       vec4 a=texture2D(uAngled,vA);
       vec4 m=texture2D(uMid,vM);
       vec4 f=texture2D(uFront,vF);
       vec4 hand=mix(a,f,smoothstep(0.37,0.63,uQ));
       vec4 phone = uQ<0.48 ? mix(a,m,smoothstep(0.14,0.48,uQ))
                            : mix(m,f,smoothstep(0.48,0.84,uQ));
       // Sharpen the weight so the mid plate falls off within a few
       // pixels of the rim. Blending it across the whole rim-to-fingertip
       // triangle drags the mid photo's fingers in as a ghost.
       gl_FragColor=mix(hand,phone,smoothstep(0.58,0.96,vW)); }`);
  mesh={pr:meshPr,
    bufs:{aA:buffer(MESH.angled.flat()), aM:buffer(MESH.mid.flat()),
          aF:buffer(MESH.front.flat()), aX:buffer(MESH.extra.flat())},
    u:{q:gl.getUniformLocation(meshPr,"uQ"), s:gl.getUniformLocation(meshPr,"uS"),
       y:gl.getUniformLocation(meshPr,"uY")},
    count:MESH.triangles.length*3};
  mesh.ib=gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(MESH.triangles.flat()),gl.STATIC_DRAW);
  gl.useProgram(meshPr);
  gl.uniform1i(gl.getUniformLocation(meshPr,"uAngled"),0);
  gl.uniform1i(gl.getUniformLocation(meshPr,"uMid"),1);
  gl.uniform1i(gl.getUniformLocation(meshPr,"uFront"),2);

  /* Screen. One quad, perspective-correct because the homography's w goes
     into gl_Position and the hardware interpolates the UVs. The radius is
     a rounded-rectangle distance in screen pixels, applied before the warp
     in effect, exactly as v3 wanted, only without a clipping layer. */
  const quadPr=compile(
    `attribute vec2 aP; uniform mat3 uH; varying vec2 vUv;
     void main(){
       vec3 p=uH*vec3(aP,1.);
       vUv=aP;
       gl_Position=vec4(p.x/560.-p.z, p.z-p.y/1120., 0., p.z); }`,
    `precision mediump float;
     varying vec2 vUv;
     uniform sampler2D uScreen; uniform float uP; uniform float uGloss;
     uniform vec3 uCurves[4];   // TL TR BR BL: rx, ry, exponent, screen px
     // Signed distance to one corner curve, positive outside it. The curve
     // is the measured glass corner inset by the gasket, fitted as a
     // superellipse, so it stays concentric with the titanium instead of
     // cutting across inside it the way one circular radius did. The
     // implicit function divided by its gradient gives a distance in
     // pixels that's plenty accurate within a few pixels of the edge,
     // which is the only place the antialiasing and gasket shading look.
     float cornerDist(vec2 px, vec2 corner, vec2 dir, vec3 c){
       vec2 uv=(px-corner)*dir;
       if(uv.x>=c.x || uv.y>=c.y) return -1e3;
       vec2 a=clamp(1.0-uv/c.xy, 0.0, 1.0);
       float f=pow(a.x,c.z)+pow(a.y,c.z)-1.0;
       vec2 g=c.z*vec2(pow(a.x,c.z-1.0)/c.x, pow(a.y,c.z-1.0)/c.y);
       return f/max(length(g),1e-5);
     }
     void main(){
       vec2 px=vUv*vec2(540.,1170.);
       float dist=-min(min(px.x,540.-px.x),min(px.y,1170.-px.y));
       dist=max(dist,cornerDist(px,vec2(0.,0.),vec2(1.,1.),uCurves[0]));
       dist=max(dist,cornerDist(px,vec2(540.,0.),vec2(-1.,1.),uCurves[1]));
       dist=max(dist,cornerDist(px,vec2(540.,1170.),vec2(-1.,-1.),uCurves[2]));
       dist=max(dist,cornerDist(px,vec2(0.,1170.),vec2(1.,-1.),uCurves[3]));
       float cover=clamp(0.5-dist/2.0, 0., 1.);
       if(cover<=0.) discard;
       vec3 c=texture2D(uScreen,vUv).rgb;
       // A real lit display runs its white almost to the bezel. V4 darkened
       // the outer 26 pixels by up to a third, and that grey vignette on
       // top of an uneven bezel is most of what read as a thick crescent.
       // Now there's just a hairline of falloff and a thin catch of light
       // along the top, and the black the visitor sees is the measured
       // 13px gasket in the photo itself.
       float edge=smoothstep(-7.,0.,dist);
       c*=1.0-0.16*edge;
       c+=vec3(0.55,0.65,0.82)*0.07*smoothstep(10.,0.,px.y)*(1.0-edge*0.4);
       // the reflection that sweeps as the glass turns through the light,
       // brightest a little past halfway, gone once it faces you, plus a
       // faint fixed sheen so the settled screen still reads as glass
       float band=vUv.x+vUv.y*0.22-mix(-0.30,1.45,uP);
       float sweep=exp(-band*band/0.012)*uGloss;
       float sheen=exp(-pow(vUv.x+vUv.y*0.35-0.24,2.0)/0.03)*0.045;
       c+=vec3(0.78,0.86,1.0)*(sweep+sheen);
       gl_FragColor=vec4(c*cover, cover); }`);
  quad={pr:quadPr, buf:buffer([0,0, 1,0, 0,1, 1,1]),
    u:{h:gl.getUniformLocation(quadPr,"uH"), p:gl.getUniformLocation(quadPr,"uP"),
       gloss:gl.getUniformLocation(quadPr,"uGloss"),
       curves:gl.getUniformLocation(quadPr,"uCurves[0]")}};
  gl.useProgram(quadPr);
  gl.uniform1i(gl.getUniformLocation(quadPr,"uScreen"),3);
  quad.tex=makeTexture(3,false);
  // 1x1 near-black until the poster lands, so the glass is never a hole
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,
                new Uint8Array([5,6,10,255]));

  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault(); stats.contextLost=true;});
  canvas.addEventListener("webglcontextrestored",()=>{initGL(); loadPlates();});
  return true;
}

/* Plates are preloaded in the head, decoded off the main thread, and
   uploaded with mipmaps before the canvas is shown. V3 waited for onload
   and uploaded non-power-of-two textures with linear filtering, which
   meant a main-thread decode whenever the network felt like it and
   shimmering aliasing on the titanium the whole time it moved. The assets
   are 1024x2048 now for exactly this reason. */
function loadImage(src){
  const img=new Image(); img.decoding="async"; img.src=src;
  return (img.decode?img.decode():Promise.resolve()).then(()=>img)
    .catch(()=>new Promise((res,rej)=>{img.onload=()=>res(img); img.onerror=rej;}));
}
function loadPlates(){
  const jobs=[[WT_BASE+"hand-angled.webp",0],[WT_BASE+"hand-mid.webp",1],
              [WT_BASE+"hand-front.webp",2]];
  return Promise.all(jobs.map(([src,unit])=>loadImage(src).then(img=>{
      makeTexture(unit,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
      gl.generateMipmap(gl.TEXTURE_2D);
    })))
    .then(()=>{ texturesReady=true; canvas.classList.add("wt-ready"); draw(current,true); })
    .catch(e=>{ console.error("plate load failed",e); domFallback(true); });
}
function loadPoster(){
  loadImage(WT_BASE+"screen-poster.jpg").then(img=>{
    if(videoLive) return;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,quad.tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    draw(current,true);
  }).catch(()=>{});
}

/* Video frames go up only when there's a new one. requestVideoFrameCallback
   where it exists, otherwise we watch currentTime. Uploading every rAF
   would double the work for a 30fps clip on a 60 or 120Hz phone. */
function uploadVideo(){
  if(wcActive){
    if(screenMode!=="gl" || !wcPendingFrame) return;
    const frame=wcPendingFrame; wcPendingFrame=null;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,quad.tex);
    try{
      if(wcTexCanvas){
        wcTexCanvas.getContext("2d").drawImage(frame,0,0,wcTexCanvas.width,wcTexCanvas.height);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,wcTexCanvas);
      }else{
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,frame);
        if(!videoLive && gl.getError()!==gl.NO_ERROR) throw new Error("direct VideoFrame upload refused");
      }
    }catch(e){
      // Some WebGL implementations won't take a VideoFrame directly. A 2D
      // canvas in between always works, so switch once and keep the frame.
      if(wcTexCanvas){ console.error("frame texture failed",e); frame.close(); return; }
      wcTexCanvas=document.createElement("canvas");
      wcTexCanvas.width=frame.displayWidth||540; wcTexCanvas.height=frame.displayHeight||1170;
      wcTexCanvas.getContext("2d").drawImage(frame,0,0,wcTexCanvas.width,wcTexCanvas.height);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,wcTexCanvas);
    }
    frame.close();
    videoLive=true; videoDirty=false; stats.uploads++;
    return;
  }
  if(screenMode!=="gl" || video.readyState<2) return;
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,quad.tex);
  try{
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
  }catch(e){ console.error("video texture failed, using DOM layer",e); domFallback(false); return; }
  if(!videoLive && gl.getError()!==gl.NO_ERROR){
    console.error("video texture error, using DOM layer"); domFallback(false); return;
  }
  videoLive=true; videoDirty=false; lastVideoTime=video.currentTime; stats.uploads++;
}
if(video.requestVideoFrameCallback){
  const onFrame=()=>{ if(wcActive) return; videoDirty=true; video.requestVideoFrameCallback(onFrame); };
  video.requestVideoFrameCallback(onFrame);
}
["loadeddata","seeked","canplay"].forEach(ev=>video.addEventListener(ev,()=>{videoDirty=true;}));

/* ---------- DOM fallback (no WebGL, or a video texture that won't upload) ---------- */
let domScreen=null, domScaler=null;
function domFallback(frontOnly){
  if(domScreen) return;
  screenMode="dom"; stats.mode=frontOnly?"no-webgl":"dom-video";
  if(frontOnly){
    window.__noGL=true;
    const img=document.createElement("img");
    img.src=WT_BASE+"hand-front.webp"; img.className="wt-fallback"; img.alt="";
    phone.insertBefore(img,canvas); canvas.remove(); gl=null;
  }
  domScaler=document.createElement("div"); domScaler.className="wt-scaler";
  domScreen=document.createElement("div"); domScreen.className="wt-screen";
  video.classList.remove("wt-texture-source"); video.controls=false;
  domScreen.appendChild(video); domScaler.appendChild(domScreen); phone.appendChild(domScaler);
  fit(); draw(current,true);
}

/* ---------- draw ---------- */
let lastP=-1, lastDrawAt=0, cachedH=null, cachedHQ=-1;
const curveData=new Float32Array(12);
function draw(p,force){
  const moved=Math.abs(p-lastP)>0.0004;
  if(!force && !moved && !videoDirty) return;
  if(videoDirty) uploadVideo();
  lastDrawAt=performance.now();
  const q=turnQ(p);
  if(gl && texturesReady){
    stats.draws++;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const v=viewFor(p);
    gl.useProgram(mesh.pr);
    attrib(mesh.pr,"aA",mesh.bufs.aA,2); attrib(mesh.pr,"aM",mesh.bufs.aM,2);
    attrib(mesh.pr,"aF",mesh.bufs.aF,2); attrib(mesh.pr,"aX",mesh.bufs.aX,4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.ib);
    gl.uniform1f(mesh.u.q,q); gl.uniform1f(mesh.u.s,v.s); gl.uniform1f(mesh.u.y,v.y);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
    if(screenMode==="gl"){
      // New video frames redraw the canvas about 30 times a second even
      // when the phone isn't moving, so the homography and corner curves
      // only get rebuilt when the turn actually changed.
      if(q!==cachedHQ){
        cachedHQ=q;
        const h=homography(1,1,screenQuad(q,p));
        cachedH=new Float32Array([h[0],h[3],h[6], h[1],h[4],h[7], h[2],h[5],1]);
        for(let i=0;i<4;i++) for(let j=0;j<3;j++)
          curveData[i*3+j]=lerp(MESH.curvesAngled[i][j],MESH.curvesFront[i][j],q);
      }
      gl.useProgram(quad.pr);
      attrib(quad.pr,"aP",quad.buf,2);
      gl.uniformMatrix3fv(quad.u.h,false,cachedH);
      gl.uniform3fv(quad.u.curves,curveData);
      gl.uniform1f(quad.u.p,p);
      gl.uniform1f(quad.u.gloss,reduced?0:0.16*Math.pow(Math.sin(Math.PI*clamp(p,0,1)),1.4));
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
  }
  if(domScreen && moved)
    domScreen.style.transform=matrix3dFor(540,1170,screenQuad(q,p));
  if(moved){
    lastP=p;
    // Light follows the turn. The glow reaches centre slightly ahead of the
    // phone and the shadow tightens under it, both easing out so the settle
    // doesn't have a second movement after the phone has stopped.
    const e=smooth(clamp(p*1.08,0,1));
    if(glow) glow.style.transform=`translate(${lerp(-62,-50,e)}%,-50%) scale(${lerp(.92,1.06,e)})`;
    if(glow) glow.style.opacity=lerp(.65,1,e);
    shadow.style.transform=`translateX(${lerp(-43,-50,e)}%) scaleX(${lerp(1.12,.94,e)})`;
    shadow.style.opacity=lerp(.75,1,e);
  }
  window.__progress=p;
}

/* ---------- sizing ---------- */
/* The backing store follows the displayed size, capped at 2x. V3 fixed it
   at 840x1680: soft on a 3x phone where the canvas covers about 350 CSS
   pixels, and needlessly large in a small desktop window. */
function fit(){
  const w=phone.clientWidth||350;
  if(gl){
    const scale=Math.min(devicePixelRatio||1,2);
    const bw=clamp(Math.round(w*scale),320,1120);
    if(canvas.width!==bw){ canvas.width=bw; canvas.height=bw*2; }
    stats.canvas=[canvas.width,canvas.height];
  }
  if(domScaler) domScaler.style.transform=`scale(${w/1120})`;
  cacheGeometry();
  draw(current,true);
}

/* ---------- scroll mapping ---------- */
/* Unchanged in spirit, because Hamza liked it: the turn runs while the
   phone travels from the bottom of the viewport to its centre, it clamps
   facing you above centre, and scrolling back up runs the same mapping in
   reverse. Nothing pinned, nothing hijacked. Two small changes. The turn
   finishes when the screen centre reaches 52% of the viewport rather than
   50%, so there's no last degree of movement arriving after the panel has
   visually settled, and the easing is a gentler smoothstep blend, because
   a full smoothstep on top of the follow lerp left a dead patch at the
   start where scrolling did almost nothing. */
/* The panel's place in the document only changes on resize or late layout,
   so it's measured then and the scroll path does arithmetic on scrollY
   alone. V4 called getBoundingClientRect() whenever the scroll position
   changed, which can force the browser to flush layout in the middle of
   the frame that's supposed to be drawing. */
let geom=null;
function cacheGeometry(){
  const r=phone.getBoundingClientRect();
  geom={top:r.top+scrollY, height:r.height, vh:innerHeight};
}
function targetProgress(){
  if(params.has("p")) return clamp(parseFloat(params.get("p")),0,1);
  if(reduced || window.__noGL) return 1;
  if(!geom) cacheGeometry();
  const centre=(geom.top-scrollY+geom.height*0.52)/geom.vh;
  const t=clamp((1.06-centre)/(1.06-0.52),0,1);
  return lerp(t,smooth(t),0.72);
}

let current=targetProgress();
let glOk=false; try{ glOk=!params.has("nogl") && initGL(); }catch(e){ console.error("WebGL init failed",e); }
if(!glOk) domFallback(true);
else { stats.mode="webgl"; loadPlates(); loadPoster(); }
fit();
let resizeT=null;
addEventListener("resize",()=>{ clearTimeout(resizeT); resizeT=setTimeout(fit,80); });
addEventListener("orientationchange",()=>setTimeout(fit,150));
addEventListener("load",cacheGeometry);

/* The loop only does work near the panel. It redraws on movement, on new
   video frames, on any scroll, and at least twice a second while the panel
   is around. That heartbeat matters: a WebGL canvas without a preserved
   drawing buffer can come back blank after Safari evicts its tiles during
   a fast scroll, and v3 skipped the draw entirely when the progress hadn't
   changed, so a blanked canvas could stay blank until you scrolled again. */
let near=true, scrolled=true;
/* The deck pins this panel and slides the iceberg over it, so the panel
   keeps intersecting the viewport at opacity 0 for the whole iceberg.
   Intersection alone therefore kept a WebGL render and a video texture
   upload running about thirty times a second, invisibly, during every
   camera travel below. The deck already says when a layer is covered,
   and the opening chart already listens; now this does too, loop and
   video together. */
const deckLayer=$("wt-panel")?.closest(".signal-journey");
const covered=()=>Boolean(deckLayer?.hasAttribute("data-covered"));
deckLayer?.addEventListener("deckvisibility",()=>{ scrolled=true; });
/* The handoff screen is the expensive one: this phone decoding and
   uploading textures while the iceberg redraws water under its blur
   card, both at full rate, measured at 96% rendering on December 19th.
   His call that night was to pause the phone, so once the iceberg
   reaches the middle of the screen the decoder (or the fallback video)
   stops and the water keeps its full rate. The phone's pose still
   tracks scroll, it's only the clip that rests, and scrolling back up
   resumes it where it left off. An observer on the top half of the
   viewport says when, so the scroll path still reads no layout. */
let icebergHalf=false; const yieldWatchers=[];
const iceberg=$("underneath");
if(iceberg) new IntersectionObserver(es=>es.forEach(e=>{
    if(e.isIntersecting===icebergHalf) return;
    icebergHalf=e.isIntersecting; yieldWatchers.forEach(f=>f());
  }),{rootMargin:"0px 0px -50% 0px"}).observe(iceberg);
addEventListener("scroll",()=>{scrolled=true;},{passive:true});
new IntersectionObserver(es=>es.forEach(e=>{ near=e.isIntersecting; if(near) draw(current,true); }),
  {rootMargin:"35% 0px"}).observe($("wt-panel"));
let prev=performance.now(), cachedY=-1, cachedTarget=current, velocity=0;
(function loop(now){
  requestAnimationFrame(loop);
  const dt=clamp(now-prev,0,250); prev=now;   // first rAF stamp can predate the script
  wcTick?.(now,dt);  // the decoder clock pauses itself while covered, so it runs before the early return
  if((!near || covered()) && !params.has("p")) return;
  if(scrollY!==cachedY || scrolled){ cachedY=scrollY; cachedTarget=targetProgress(); }
  const t=cachedTarget;
  /* A critically damped spring instead of v4's first-order lerp. The lerp
     changes speed the instant the finger does, which is what makes small
     scrolls feel twitchy; the spring carries a velocity, so the phone
     accelerates and settles like something with weight. Omega 26 gives
     the same steady-state lag the 78ms lerp had (2/omega is 77ms), so it
     still tracks the finger just as closely, and critical damping means
     it can't overshoot past facing you and come back. Integrated in
     closed form, so a long frame can't make it unstable. */
  if(dt>0){
    const w=26, d=dt/1000, e=Math.exp(-w*d), x=current-t;
    const next=t+e*(x+(velocity+w*x)*d);
    velocity=e*(velocity-w*(velocity+w*x)*d);
    current=next;
  }
  if(reduced || window.__noGL){ current=t; velocity=0; }   // static poses never animate in
  if(Math.abs(t-current)<0.0004 && Math.abs(velocity)<0.002){ current=t; velocity=0; }
  // Poll as well as listening: requestVideoFrameCallback goes quiet for
  // a nearly invisible video in some browsers, and a stalled screen is
  // exactly the bug we're fixing.
  if(!wcActive && video.readyState>=2 && video.currentTime!==lastVideoTime) videoDirty=true;
  draw(current, scrolled || now-lastDrawAt>500);
  scrolled=false;
})(prev);

/* Playback. Safari decides per session whether a muted video element may
   play without a tap, and December 2026 testing on a real phone showed no
   placement, retry loop, or autoplay attribute changes its mind once it
   says no: one session accepted the third try, another rejected all 70.
   A play button isn't on the table, so the primary path doesn't ask. We
   decode the clip ourselves with VideoDecoder and hand frames to the same
   WebGL texture the video element used to feed. Please don't "simplify"
   this back to a <video>; that was the bug.

   The clip ships as screen.wc, a flat asset scripts/extract-iphone-clip.py
   builds from screen.mp4, so the page carries no demuxer. The markup has
   no video source on purpose: a browser that can decode shouldn't also
   fetch the mp4, so the fallback sets the source only when it needs it.
   The poster stays in the markup and in the texture, which is also the
   reduced-motion still. */
function startVideoElement(){
  if(!video.getAttribute("src")) video.src=WT_BASE+"screen.mp4";
  // Buffer from here, not from first sight. The clip is 1.8 MB and the
  // panel is the second screen, so waiting until it is near meant staring
  // at the poster for about five seconds.
  video.preload="auto";
  if(video.readyState<3) video.load();
  let videoNear=false;
  const syncVideo=()=>{ videoNear && !covered() && !icebergHalf ? video.play().catch(()=>{}) : video.pause(); };
  yieldWatchers.push(syncVideo);
  new IntersectionObserver(es=>es.forEach(e=>{ videoNear=e.isIntersecting; syncVideo(); }),
    {rootMargin:"60% 0px 60% 0px"}).observe($("wt-panel"));
  deckLayer?.addEventListener("deckvisibility",syncVideo);
}
if(params.has("t")){
  // Pinned-frame shots keep using the video element; seeking a paused
  // clip needs no permission.
  video.src=WT_BASE+"screen.mp4"; video.preload="auto"; video.pause();
  const seek=()=>{ video.currentTime=parseFloat(params.get("t")); };
  if(video.readyState>=1) seek(); else video.addEventListener("loadedmetadata",seek,{once:true});
} else if(reduced){
  /* The poster is the still. Nothing fetches or decodes. */
} else if(!glOk){
  startVideoElement();  // no WebGL means the DOM layer needs a real video
} else {
  let wcAsset=null, wcDecoder=null, wcFrames=[], wcFeed=0, wcTimeUs=0;
  let wcSeen=false, wcRunning=false, wcStarted=false, wcUserPaused=false;
  let wcSeekDiscardUs=-1, wcFlushed=false, wcDone=false;
  const wcFallback=err=>{
    if(wcDone) return; wcDone=true;
    console.warn("WebCodecs unavailable, using the video element",err||"");
    wcTick=null; wcActive=false;
    try{ wcDecoder?.close(); }catch(e){}
    wcFrames.forEach(f=>f.close()); wcFrames=[]; wcPendingFrame?.close(); wcPendingFrame=null;
    // Undo the shim, if it ever went on, so the element is itself again.
    ["duration","currentTime","paused","ended","readyState","play","pause",
     "requestVideoFrameCallback"].forEach(k=>delete video[k]);
    startVideoElement();
  };
  function wcParse(buf){
    const dv=new DataView(buf);
    if(new TextDecoder().decode(new Uint8Array(buf,0,4))!=="BCSW") throw new Error("bad asset magic");
    const hl=dv.getUint32(8,true);
    const h=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,12,hl)));
    let p=12+hl;
    const cl=dv.getUint32(p,true); p+=4;
    h.description=buf.slice(p,p+cl); p+=cl;
    h.samples=[];
    for(let i=0;i<h.sampleCount;i++,p+=20) h.samples.push({
      pts:dv.getInt32(p,true), dur:dv.getUint32(p+4,true),
      off:dv.getUint32(p+8,true), size:dv.getUint32(p+12,true), key:dv.getUint8(p+16)===1});
    h.dataAt=p; h.buf=buf;
    return h;
  }
  function wcNewDecoder(fromSample){
    try{ wcDecoder?.close(); }catch(e){}
    wcFrames.forEach(f=>f.close()); wcFrames=[]; wcFeed=fromSample; wcFlushed=false;
    const dec=new VideoDecoder({
      output:frame=>{
        if(dec!==wcDecoder){ frame.close(); return; }
        if(wcSeekDiscardUs>=0 && frame.timestamp+(frame.duration||33333)<=wcSeekDiscardUs){
          frame.close(); wcFeedMore();  // a seek may discard 200 frames; don't wait for the render loop between batches
          return;
        }
        // The decoder reorders B-frames itself, but a sorted insert costs
        // nothing at this buffer size and doesn't trust it to.
        let i=wcFrames.length;
        while(i>0 && wcFrames[i-1].timestamp>frame.timestamp) i--;
        wcFrames.splice(i,0,frame);
      },
      error:e=>wcFallback(e),
    });
    wcDecoder=dec;
    dec.configure({codec:wcAsset.codec,codedWidth:wcAsset.width,codedHeight:wcAsset.height,
      description:wcAsset.description});
  }
  function wcFeedMore(){
    // About half a second of decode-ahead. Enough that a slow frame
    // doesn't stall the clock, few enough that we're never holding a
    // pile of VideoFrames the phone has to keep alive.
    while(wcDecoder && wcFeed<wcAsset.samples.length &&
          wcFrames.length+wcDecoder.decodeQueueSize<16){
      const s=wcAsset.samples[wcFeed++];
      try{
        wcDecoder.decode(new EncodedVideoChunk({type:s.key?"key":"delta",
          timestamp:s.pts,duration:s.dur,
          data:new Uint8Array(wcAsset.buf,wcAsset.dataAt+s.off,s.size)}));
      }catch(e){ wcFallback(e); return; }
    }
    // B-frame reordering holds the last frames back until somebody says
    // there aren't any more coming.
    if(wcDecoder && wcFeed>=wcAsset.samples.length && !wcFlushed){
      wcFlushed=true; wcDecoder.flush().catch(()=>{});
    }
  }
  function wcSeek(sec){
    if(!wcAsset) return;
    const target=clamp(sec*1e6,0,wcAsset.durationUs-1);
    let at=0;
    wcAsset.samples.forEach((s,i)=>{ if(s.key && s.pts<=target) at=i; });
    wcTimeUs=target; wcSeekDiscardUs=target; wcStarted=true;
    wcNewDecoder(at); wcFeedMore();
    video.dispatchEvent(new Event("seeked"));
    video.dispatchEvent(new Event("timeupdate"));
  }
  function wcShim(){
    /* index-journey.js reads duration and currentTime for the liquid
       progress line, seeks on milestone clicks, and listens for play,
       seeked and timeupdate. Shadowing those members on the element
       keeps all of it working without the journey knowing the frames
       come from a decoder now. */
    const def=(k,get,set)=>Object.defineProperty(video,k,{configurable:true,get,set});
    def("duration",()=>wcAsset?wcAsset.durationUs/1e6:NaN);
    def("currentTime",()=>wcTimeUs/1e6,v=>wcSeek(v));
    def("paused",()=>!wcRunning);
    def("ended",()=>false);
    def("readyState",()=>wcStarted?4:(wcFrames.length?2:0));
    video.play=()=>{ wcUserPaused=false; return Promise.resolve(); };
    video.pause=()=>{ wcUserPaused=true; };
    video.requestVideoFrameCallback=cb=>requestAnimationFrame(()=>cb(performance.now(),{}));
  }
  wcTick=(now,dt)=>{
    if(!wcAsset || !wcDecoder) return;
    // Plate failure can move us to the DOM layer after decoding started.
    if(screenMode!=="gl"){ wcFallback(new Error("DOM fallback took over")); return; }
    wcFeedMore();
    const want=wcSeen && near && !covered() && !icebergHalf && !document.hidden && !wcUserPaused;
    if(want && !wcStarted && wcFrames.length){
      wcStarted=true; wcTimeUs=Math.max(wcTimeUs,wcFrames[0].timestamp);
    }
    const running=want && wcStarted;
    if(running!==wcRunning){
      wcRunning=running;
      video.dispatchEvent(new Event(running?"play":"pause"));
    }
    if(!running) return;
    if(wcFrames.length) wcTimeUs+=dt*1000;
    else if(wcFeed<wcAsset.samples.length) return;  // freeze the clock, never skip content
    if(wcTimeUs>=wcAsset.durationUs){
      wcTimeUs=0; wcSeekDiscardUs=-1; wcNewDecoder(0); wcFeedMore();
      video.dispatchEvent(new Event("timeupdate"));
      return;
    }
    while(wcFrames.length>1 && wcFrames[0].timestamp+(wcFrames[0].duration||33333)<=wcTimeUs)
      wcFrames.shift().close();
    if(wcFrames.length && wcFrames[0].timestamp<=wcTimeUs){
      wcPendingFrame?.close();
      wcPendingFrame=wcFrames.shift(); videoDirty=true;
      if(wcSeekDiscardUs>=0) wcSeekDiscardUs=-1;
      if(!wcTick.lastTu || now-wcTick.lastTu>250){ wcTick.lastTu=now; video.dispatchEvent(new Event("timeupdate")); }
    }
    wcFeedMore();
  };
  // The clip is 1.8MB and decoding starts as soon as it lands, so it
  // waits until the phone is about to enter, or the visitor has
  // had the hero to themselves for a few seconds. Fetching it at load made it compete with the hero
  // chart, the hand plates, and the live data for the same first seconds.
  let wcLoadStarted=false;
  const wcLoad=()=>{ if(wcLoadStarted) return; wcLoadStarted=true; wcFetch(); };
  new IntersectionObserver((es,o)=>{ if(es.some(e=>e.isIntersecting)){ o.disconnect(); wcLoad(); } },
    {rootMargin:"20% 0px"}).observe($("wt-panel"));
  setTimeout(()=>{ if("requestIdleCallback" in window) requestIdleCallback(wcLoad,{timeout:3000}); else wcLoad(); },5000);
  async function wcFetch(){
    if(typeof VideoDecoder==="undefined" || typeof EncodedVideoChunk==="undefined"){
      wcFallback(); return;
    }
    try{
      const res=await fetch(WT_BASE+"screen.wc?v=20261218");
      if(!res.ok) throw new Error("asset "+res.status);
      wcAsset=wcParse(await res.arrayBuffer());
      const support=await VideoDecoder.isConfigSupported({codec:wcAsset.codec,
        codedWidth:wcAsset.width,codedHeight:wcAsset.height,description:wcAsset.description});
      if(!support.supported){ wcFallback(); return; }
      wcActive=true; wcShim(); wcNewDecoder(0); wcFeedMore();
    }catch(e){ wcFallback(e); }
  }
  // The clock waits for first sight, so visitors get the clip from the
  // beginning instead of joining it halfway through.
  new IntersectionObserver(es=>es.forEach(e=>{
    if(e.isIntersecting) wcSeen=true;
  }),{threshold:0.2}).observe($("wt-panel"));
}
})();
