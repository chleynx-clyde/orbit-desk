// Orbit 编写的离线 CTF 速查示例；仅展示和复制，不自动执行。
module.exports = [
  { name: '文件初检', summary: '先识别格式、大小与散列，保存样本指纹。', examples: [
    { label: '识别文件类型', code: 'file <样本文件>' },
    { label: '查看头部字节', code: 'xxd -l 128 <样本文件>' },
    { label: '计算 SHA-256（Linux / macOS）', code: 'sha256sum <样本文件>\nshasum -a 256 <样本文件>' }
  ], note: '仅在授权或隔离环境中分析未知样本；file 的判断来自文件头，不代表文件安全。', url: 'https://ctf-wiki.org/misc/introduction/' },
  { name: 'strings · 二进制文本', summary: '搜索可打印字符，再按关键词筛选。', examples: [
    { label: '扫描完整文件', code: 'strings -a -n 6 <样本文件>' },
    { label: '按关键信息过滤', code: 'strings -a -n 6 <样本文件> | grep -Ei "flag|password|http"' }
  ], note: '字符串不会覆盖压缩、加密或混淆内容；检查结果时注意编码。', url: 'https://sourceware.org/binutils/docs/binutils/strings.html' },
  { name: 'xxd · 十六进制', summary: '检查魔数、偏移与特定区域。', examples: [
    { label: '查看文件开头', code: 'xxd -l 256 <样本文件>' },
    { label: '指定偏移和长度', code: 'xxd -s 0x100 -l 64 <样本文件>' },
    { label: '还原纯十六进制文本', code: 'xxd -r -p <十六进制.txt> > <输出.bin>' }
  ], note: '最后一条会写入目标文件，请先核对输出路径。', url: 'https://manpages.debian.org/xxd' },
  { name: 'binwalk · 固件初检', summary: '检查嵌入文件与常见压缩格式。', examples: [
    { label: '扫描签名', code: 'binwalk <样本文件>' },
    { label: '查看熵分布', code: 'binwalk -E <样本文件>' }
  ], note: 'binwalk 的不同版本命令参数可能变化；自动提取不可信固件前请先隔离。', url: 'https://github.com/ReFirmLabs/binwalk' },
  { name: 'exiftool · 元数据', summary: '查看图片、文档和媒体文件中的元数据。', examples: [
    { label: '查看全部常用字段', code: 'exiftool <样本文件>' },
    { label: '时间、GPS 与软件字段', code: 'exiftool -time:all -gps:all -software <样本文件>' }
  ], note: '元数据也可能包含私人信息，避免上传敏感样本。', url: 'https://exiftool.org/' },
  { name: 'ZIP · 安全预览', summary: '先看压缩包目录和路径，再决定是否解压。', examples: [
    { label: '列出 ZIP 内容', code: 'unzip -l <样本.zip>' },
    { label: '测试压缩包完整性', code: 'unzip -t <样本.zip>' },
    { label: '解压至隔离目录', code: 'unzip <样本.zip> -d <隔离目录>' }
  ], note: '警惕路径穿越、压缩炸弹和符号链接；不能以能解压作为安全依据。', url: 'https://ctf-wiki.org/misc/archive/' },
  { name: 'tshark · 离线流量', summary: '先看协议层次，再提取可疑 DNS/HTTP 字段。', examples: [
    { label: '协议统计', code: 'tshark -r <流量.pcapng> -q -z io,phs' },
    { label: '读取 DNS 查询', code: 'tshark -r <流量.pcapng> -Y "dns.flags.response == 0" -T fields -e dns.qry.name' },
    { label: 'HTTP Host 和请求路径', code: 'tshark -r <流量.pcapng> -Y http.request -T fields -e http.host -e http.request.uri' }
  ], note: '这些命令只读取本地抓包；HTTP 字段无法直接从加密的 TLS 流量中获取。', url: 'https://www.wireshark.org/docs/man-pages/tshark.html' },
  { name: 'tcpdump · 抓包过滤', summary: '仅在授权的实验网络抓取并查看指定流量。', examples: [
    { label: '离线读取已有抓包', code: 'tcpdump -nn -r <流量.pcap>' },
    { label: '查看 DNS 报文', code: 'tcpdump -nn -r <流量.pcap> "port 53"' }
  ], note: '示例不主动抓取网络；离线文件也可能包含凭据或隐私信息。', url: 'https://www.tcpdump.org/manpages/tcpdump.1.html' },
  { name: 'ELF · 基本信息', summary: '静态识别架构、节区和符号。', examples: [
    { label: '文件头与架构', code: 'readelf -h <程序>' },
    { label: '节区表', code: 'readelf -S <程序>' },
    { label: '动态符号', code: 'readelf --dyn-syms <程序>' }
  ], note: 'readelf 为静态检查，不运行二进制；不同格式（如 PE/Mach-O）需其他工具。', url: 'https://sourceware.org/binutils/docs/binutils/readelf.html' },
  { name: 'objdump · 反汇编', summary: '查看 ELF 程序的汇编和动态导入。', examples: [
    { label: 'Intel 语法反汇编', code: 'objdump -d -M intel <程序>' },
    { label: '反汇编指定函数', code: 'objdump -d -M intel --disassemble=main <程序>' },
    { label: '查看动态符号', code: 'objdump -T <程序>' }
  ], note: '架构和工具链版本影响反汇编输出；用 file/readelf 先确认格式。', url: 'https://sourceware.org/binutils/docs/binutils/objdump.html' },
  { name: 'checksec · 缓解措施', summary: '核对 PIE、NX、Canary、RELRO 等二进制保护。', examples: [
    { label: '查看单个程序', code: 'checksec --file=<程序>' },
    { label: '用 pwntools 查看', code: `python3 -c "from pwn import ELF; print(ELF('./challenge').checksec())"` }
  ], note: 'checksec 的命令参数依发行版不同，以 --help 为准；pwntools 需单独安装。', url: 'https://github.com/slimm609/checksec' },
  { name: 'gdb · 调试', summary: '在实验环境里调试本地 ELF。', examples: [
    { label: '启动调试器', code: 'gdb -q <程序>' },
    { label: '常用调试器命令', code: 'break main\nrun\ninfo registers\nx/16gx $rsp' }
  ], note: '运行未知程序可能有副作用；务必在隔离环境中调试。', url: 'https://sourceware.org/gdb/current/onlinedocs/gdb.html' },
  { name: 'pwntools · ELF 和字节', summary: '通过 Python 读取二进制符号，组合字节。', examples: [
    { label: '查询符号地址', code: 'from pwn import ELF\ne = ELF("./challenge")\nprint(e.symbols.get("main"))' },
    { label: '小端 64 位整数', code: 'from pwn import p64, u64\nraw = p64(0x41424344)\nprint(hex(u64(raw)))' }
  ], note: 'pwntools 是独立安装的 Python 包，不是 Python 标准库。', url: 'https://docs.pwntools.com/' },
  { name: 'pwntools · cyclic', summary: '本地构造循环模式并计算覆盖偏移。', examples: [
    { label: '生成模式', code: 'python3 -c "from pwn import cyclic; print(cyclic(120).decode())"' },
    { label: '在 Python 中找偏移', code: 'from pwn import cyclic, cyclic_find\npattern = cyclic(120)\nprint(cyclic_find(pattern[40:44]))' }
  ], note: 'cyclic_find 的 n/架构要与生成模式一致；只对自有实验程序使用。', url: 'https://docs.pwntools.com/en/stable/util/cyclic.html' },
  { name: 'Python · 整数与字节', summary: 'CTF 编码题中常用的 bytes 转换。', examples: [
    { label: '整数转换为字节', code: 'n = 0x414243\nprint(n.to_bytes(3, "big"))' },
    { label: '字节转整数', code: 'raw = b"ABC"\nprint(int.from_bytes(raw, "big"))' },
    { label: '查看字节十六进制', code: 'print(b"flag".hex())' }
  ], note: 'big/little 端序必须与题目二进制格式一致。', url: 'https://docs.python.org/3/library/stdtypes.html' },
  { name: 'Python · Base64', summary: '离线尝试 Base64 编解码。', examples: [
    { label: '解码到字节', code: 'import base64\nraw = base64.b64decode("aGVsbG8=")\nprint(raw)' },
    { label: '编码字节', code: 'import base64\nprint(base64.b64encode(b"hello").decode("ascii"))' },
    { label: '校验输入格式', code: 'import base64\nprint(base64.b64decode("aGVsbG8=", validate=True))' }
  ], note: '结果是 bytes；不要盲目按 UTF-8 解码任意二进制。', url: 'https://docs.python.org/3/library/base64.html' },
  { name: 'Python · XOR', summary: '逐字节异或，查看简单编码样本。', examples: [
    { label: '按单字节密钥异或', code: 'raw = b"ABC"\nkey = 0x20\nprint(bytes(byte ^ key for byte in raw))' },
    { label: '重复密钥异或', code: 'raw = b"ABC"\nkey = b"K"\nprint(bytes(byte ^ key[i % len(key)] for i, byte in enumerate(raw)))' }
  ], note: '仅供离线数据分析；key 不能为空，异或运算是可逆的。', url: 'https://docs.python.org/3/library/stdtypes.html' },
  { name: 'Python · 频率统计', summary: '统计字符或字节出现次数。', examples: [
    { label: '统计字节频次', code: 'from collections import Counter\nprint(Counter(b"ABBA").most_common())' },
    { label: '按频次输出字符', code: 'from collections import Counter\nprint(Counter("BANANA").most_common())' }
  ], note: '输出是 (字符/整数, 出现次数)；字节迭代产生整数。', url: 'https://docs.python.org/3/library/collections.html' },
  { name: 'Python · 正则提取', summary: '从文本中搜索 flag、URL 等模式。', examples: [
    { label: '提取 flag 模式', code: 'import re\ntext = "flag{demo}"\nprint(re.findall(r"flag\\{[^}]+\\}", text))' },
    { label: '匹配带协议的 URL', code: 'import re\ntext = "visit https://example.org/path"\nprint(re.findall(r"https?://\\S+", text))' }
  ], note: '正则按题目实际格式调整，不要把模糊匹配结果当最终答案。', url: 'https://docs.python.org/3/library/re.html' },
  { name: 'Python · struct', summary: '按字节序解读二进制整数。', examples: [
    { label: '读取小端 32 位整数', code: 'import struct\nraw = bytes.fromhex("01000000")\nvalue, = struct.unpack("<I", raw)\nprint(value)' },
    { label: '打包大端 16 位数', code: 'import struct\nraw = struct.pack(">H", 0x1234)' }
  ], note: '需要先确认长度：I 需要 4 字节，H 需要 2 字节。', url: 'https://docs.python.org/3/library/struct.html' },
  { name: 'Python · 压缩数据', summary: '识别 zlib/gzip 再离线解压。', examples: [
    { label: 'zlib 数据', code: 'import zlib\nraw = zlib.compress(b"hello")\nprint(zlib.decompress(raw))' },
    { label: 'gzip 数据', code: 'import gzip\nraw = gzip.compress(b"hello")\nprint(gzip.decompress(raw))' }
  ], note: '格式需匹配；对未知压缩包注意解压后数据量。', url: 'https://docs.python.org/3/library/zlib.html' },
  { name: 'Python · ZIP 成员', summary: '检查 ZIP 内部条目，不直接提取。', examples: [
    { label: '列出文件名', code: 'from zipfile import ZipFile\nwith ZipFile("sample.zip") as archive:\n    print(archive.namelist())' },
    { label: '读取指定小文件', code: 'from zipfile import ZipFile\nwith ZipFile("sample.zip") as archive:\n    print(archive.read("note.txt")[:256])' }
  ], note: '先确认压缩包内有对应成员；不可信包应关注大小和成员路径。', url: 'https://docs.python.org/3/library/zipfile.html' },
  { name: 'OpenSSL · 哈希', summary: '本地计算文件摘要。', examples: [
    { label: 'SHA-256 摘要', code: 'openssl dgst -sha256 <样本文件>' },
    { label: 'SHA-1 摘要', code: 'openssl dgst -sha1 <样本文件>' }
  ], note: 'SHA-1 不应用于新的安全完整性设计；这里只用于识别历史样本。', url: 'https://docs.openssl.org/master/man1/openssl-dgst/' },
  { name: 'OpenSSL · 证书', summary: '静态检查证书的主体、颁发者及有效期。', examples: [
    { label: '完整证书信息', code: 'openssl x509 -in <证书.pem> -noout -text' },
    { label: '主题及截止时间', code: 'openssl x509 -in <证书.pem> -noout -subject -issuer -enddate' }
  ], note: '不要把私钥内容粘贴进公开服务。', url: 'https://docs.openssl.org/master/man1/openssl-x509/' },
  { name: 'hashcat · 帮助和模式', summary: '在本机查询支持的哈希格式。', examples: [
    { label: '查看版本', code: 'hashcat --version' },
    { label: '查看参数和示例', code: 'hashcat --help' }
  ], note: '哈希类型和设备支持依版本不同；仅对授权测试数据做口令强度评估。', url: 'https://hashcat.net/wiki/' },
  { name: 'nmap · 本地实验', summary: '确认自身实验主机开放的端口与服务。', examples: [
    { label: '本机端口', code: 'nmap -sT 127.0.0.1' },
    { label: '指定本机端口', code: 'nmap -sT -p 80,443 127.0.0.1' }
  ], note: '示例目标仅是本机；扫描其他主机前应确认授权范围。', url: 'https://nmap.org/book/man.html' },
  { name: 'socat · 本地监听', summary: '在隔离实验中接收本机连接。', examples: [
    { label: '监听本地测试端口', code: 'socat TCP-LISTEN:9000,bind=127.0.0.1,reuseaddr -' },
    { label: '连接本地测试端口', code: 'socat - TCP:127.0.0.1:9000' }
  ], note: '仅绑定本地回环地址，不要直接暴露到公网。', url: 'http://www.dest-unreach.org/socat/doc/socat.html' },
  { name: 'SQLite · 数据库初检', summary: '离线查看 SQLite 的表和架构。', examples: [
    { label: '查看表', code: 'sqlite3 <样本.db> .tables' },
    { label: '查看表定义', code: 'sqlite3 <样本.db> .schema' }
  ], note: '建议先复制数据库、WAL 和 SHM 再分析；直接打开原库可能变更辅助文件。', url: 'https://sqlite.org/cli.html' },
  { name: 'jq · JSON 整理', summary: '在本地提取 JSON 字段。', examples: [
    { label: '美化 JSON', code: 'jq . <数据.json>' },
    { label: '提取对象名称', code: 'jq -r ".items[]?.name" <数据.json>' }
  ], note: '复杂路径需检查数据结构；jq 过滤器应使用适合 shell 的引号。', url: 'https://jqlang.github.io/jq/manual/' },
  { name: 'CyberChef · 离线配方', summary: '在 Orbit 内组合解码、解压、哈希操作。', examples: [
    { label: '在 Orbit 中打开', code: 'Orbit Search → CyberChef' },
    { label: '示例处理链', code: 'From Base64 → Gunzip → Decode text' }
  ], note: 'CyberChef 首次使用需要安装离线包；之后在本机浏览器中处理数据。', url: 'https://github.com/gchq/CyberChef' }
]
