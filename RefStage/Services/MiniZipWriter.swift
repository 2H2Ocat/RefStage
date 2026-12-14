import Foundation

/// 외부 라이브러리 의존성 없이 Procreate `.swatches` 아카이브를 생성하기 위한
/// 표준 PKZIP (Store / Method 0 + CRC-32) 라이터입니다.
enum MiniZipWriter {
    struct Entry {
        let fileName: String
        let data: Data
    }

    static func createZip(entries: [Entry]) -> Data {
        var archive = Data()
        var centralDirectory = Data()
        var localHeaderOffsets: [UInt32] = []

        for entry in entries {
            let nameData = Data(entry.fileName.utf8)
            let crc = crc32(entry.data)
            let size = UInt32(entry.data.count)
            let localOffset = UInt32(archive.count)
            localHeaderOffsets.append(localOffset)

            // Local File Header (30 bytes + filename)
            archive.appendUInt32LE(0x04034B50) // Local file header signature
            archive.appendUInt16LE(20)         // Version needed to extract (2.0)
            archive.appendUInt16LE(0)          // General purpose bit flag
            archive.appendUInt16LE(0)          // Compression method: 0 = Store
            archive.appendUInt16LE(0)          // Last mod file time
            archive.appendUInt16LE(0)          // Last mod file date
            archive.appendUInt32LE(crc)        // CRC-32
            archive.appendUInt32LE(size)       // Compressed size
            archive.appendUInt32LE(size)       // Uncompressed size
            archive.appendUInt16LE(UInt16(nameData.count))
            archive.appendUInt16LE(0)          // Extra field length
            archive.append(nameData)
            archive.append(entry.data)

            // Central Directory File Header (46 bytes + filename)
            centralDirectory.appendUInt32LE(0x02014B50) // Central file header signature
            centralDirectory.appendUInt16LE(20)         // Version made by
            centralDirectory.appendUInt16LE(20)         // Version needed
            centralDirectory.appendUInt16LE(0)          // Flag
            centralDirectory.appendUInt16LE(0)          // Compression method: Store
            centralDirectory.appendUInt16LE(0)          // Time
            centralDirectory.appendUInt16LE(0)          // Date
            centralDirectory.appendUInt32LE(crc)        // CRC-32
            centralDirectory.appendUInt32LE(size)       // Compressed size
            centralDirectory.appendUInt32LE(size)       // Uncompressed size
            centralDirectory.appendUInt16LE(UInt16(nameData.count))
            centralDirectory.appendUInt16LE(0)          // Extra length
            centralDirectory.appendUInt16LE(0)          // Comment length
            centralDirectory.appendUInt16LE(0)          // Disk number start
            centralDirectory.appendUInt16LE(0)          // Internal file attributes
            centralDirectory.appendUInt32LE(0)          // External file attributes
            centralDirectory.appendUInt32LE(localOffset)
            centralDirectory.append(nameData)
        }

        let centralOffset = UInt32(archive.count)
        let centralSize = UInt32(centralDirectory.count)
        archive.append(centralDirectory)

        // End of Central Directory Record (22 bytes)
        archive.appendUInt32LE(0x06054B50)
        archive.appendUInt16LE(0)
        archive.appendUInt16LE(0)
        archive.appendUInt16LE(UInt16(entries.count))
        archive.appendUInt16LE(UInt16(entries.count))
        archive.appendUInt32LE(centralSize)
        archive.appendUInt32LE(centralOffset)
        archive.appendUInt16LE(0)

        return archive
    }

    private static let crcTable: [UInt32] = {
        (0..<256).map { i -> UInt32 in
            var c = UInt32(i)
            for _ in 0..<8 {
                c = (c & 1) != 0 ? (0xEDB88320 ^ (c >> 1)) : (c >> 1)
            }
            return c
        }
    }()

    private static func crc32(_ data: Data) -> UInt32 {
        var crc: UInt32 = 0xFFFFFFFF
        for byte in data {
            let idx = Int((crc ^ UInt32(byte)) & 0xFF)
            crc = crcTable[idx] ^ (crc >> 8)
        }
        return crc ^ 0xFFFFFFFF
    }
}

private extension Data {
    mutating func appendUInt16LE(_ value: UInt16) {
        var le = value.littleEndian
        Swift.withUnsafeBytes(of: &le) { append(contentsOf: $0) }
    }

    mutating func appendUInt32LE(_ value: UInt32) {
        var le = value.littleEndian
        Swift.withUnsafeBytes(of: &le) { append(contentsOf: $0) }
    }
}
