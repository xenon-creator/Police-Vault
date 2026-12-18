package com.example.engine.forensics

import kotlinx.serialization.Serializable
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * Mandatory forensic caution library (Section 7 / P5-S9 & Rule R7/R9).
 */
object CautionLibrary {
  val cautions = mapOf(
    "HIGH_CALL_FREQUENCY" to "High call frequency shows communication volume only; it does not establish intent, conspiracy, or guilt.",
    "COMMON_CELL_SITE" to "Common cell-site association shows overlapping radio coverage sectors, not exact handset co-location.",
    "IP_MATCH" to "An IP address does not by itself identify an individual; CGNAT/NAT port mapping and subscriber verification are required.",
    "IMEI_IMSI" to "IMEI/IMSI association reflects network signalling logs only; dual-SIM or cloned/repaired hardware must be evaluated.",
    "TIMESTAMP_OVERLAP" to "Timestamp overlap may reflect timezone offsets, clock drift, or network buffering rather than simultaneous action.",
    "ANOMALY_FLAG" to "Rule-based anomaly flags highlight statistical patterns for human analyst review; they are never automated guilt scores.",
  )
}

@Serializable
data class DataQualityReport(
  val totalRows: Int,
  val parsedRows: Int,
  val rejectedRows: Int,
  val duplicateRows: Int,
  val missingTimestampRows: Int,
  val invalidNumberRows: Int,
  val timezoneAmbiguityCount: Int,
  val rowErrors: List<String>,
)

@Serializable
data class CdrNormalizedRow(
  val sourceFile: String,
  val rowNo: Int,
  val callingNumber: String,
  val calledNumber: String,
  val callType: String, // INCOMING, OUTGOING, MISSED, SMS
  val durationSec: Long,
  val tsUtcMillis: Long?,
  val tsOriginal: String,
  val tzOffset: String,
  val cellId: String,
  val imei: String = "",
)

@Serializable
data class IpdrNormalizedRow(
  val sourceFile: String,
  val rowNo: Int,
  val subscriberId: String,
  val sourceIp: String,
  val translatedPort: Int?,
  val destIp: String,
  val destPort: Int?,
  val protocol: String,
  val bytesTransferred: Long,
  val tsUtcMillis: Long?,
  val tsOriginal: String,
  val tzOffset: String,
  val attributionLimitation: String?,
)

@Serializable
data class TowerReference(
  val cellId: String,
  val lacOrTac: String,
  val sector: String,
  val areaLabel: String,
  val lat: Double?,
  val lon: Double?,
  val approxRadiusM: Int,
  val provider: String,
)

data class CdrContactSummary(
  val number: String,
  val totalCalls: Int,
  val incomingCount: Int,
  val outgoingCount: Int,
  val missedCount: Int,
  val totalDurationSec: Long,
  val firstInteractionMs: Long?,
  val lastInteractionMs: Long?,
  val sourceRows: List<String>, // "file:row"
)

data class CdrAnalysisResult(
  val totalRecords: Int,
  val totalDurationSec: Long,
  val missedCount: Int,
  val contactSummaries: List<CdrContactSummary>,
  val hourlyDistribution: IntArray, // 24 buckets
  val commonContactsBetweenTargets: List<String>,
  val anomalyFlags: List<AnomalyFlag>,
)

data class IpdrAnalysisResult(
  val totalSessions: Int,
  val totalBytes: Long,
  val missingPortCount: Int,
  val ambiguousTzCount: Int,
  val topDestinations: List<Pair<String, Int>>,
  val protocolCounts: Map<String, Int>,
  val limitations: List<String>,
)

data class CellSiteEvent(
  val sourceFile: String,
  val rowNo: Int,
  val identifier: String,
  val cellId: String,
  val tsUtcMillis: Long?,
  val tsOriginal: String,
  val mappedTower: TowerReference?, // null -> UNMAPPED (never fabricated!)
)

data class AnomalyFlag(
  val ruleName: String,
  val threshold: String,
  val observedValue: String,
  val cautionKey: String,
  val sourceRows: List<String>,
)

data class CorrelationTimelineItem(
  val tsUtcMillis: Long,
  val tsDisplay: String,
  val sourceKind: String, // CDR, IPDR, CELL_SITE, EVIDENCE_CAPTURE
  val summary: String,
  val sourceRef: String, // file:row or captureId
  val clockOrTzWarning: String? = null,
)

object ForensicParser {
  private val datePatterns = listOf(
    "yyyy-MM-dd'T'HH:mm:ssXXX",
    "yyyy-MM-dd'T'HH:mm:ss'Z'",
    "yyyy-MM-dd'T'HH:mm:ss",
    "yyyy-MM-dd HH:mm:ss Z",
    "yyyy-MM-dd HH:mm:ss",
    "dd-MM-yyyy HH:mm:ss",
    "dd/MM/yyyy HH:mm:ss",
  )

  fun splitCsvLine(line: String, delimiter: Char = ','): List<String> {
    val cells = mutableListOf<String>()
    val current = StringBuilder()
    var inQuotes = false
    var i = 0
    while (i < line.length) {
      val c = line[i]
      if (c == '"') {
        if (inQuotes && i + 1 < line.length && line[i + 1] == '"') {
          current.append('"')
          i += 2
          continue
        }
        inQuotes = !inQuotes
      } else if (c == delimiter && !inQuotes) {
        cells += current.toString().trim()
        current.clear()
      } else {
        current.append(c)
      }
      i++
    }
    cells += current.toString().trim()
    return cells
  }

  fun detectDelimiter(headerLine: String): Char {
    val candidates = listOf(',', ';', '\t', '|')
    return candidates.maxByOrNull { ch -> headerLine.count { it == ch } } ?: ','
  }

  fun parseTimestamp(raw: String, defaultTzOffset: String = "+05:30"): Triple<Long?, String, Boolean> {
    val trimmed = raw.trim()
    if (trimmed.isBlank()) return Triple(null, "MISSING", true)
    val hasExplicitTz = trimmed.endsWith("Z") || Regex("[+-]\\d{2}:?\\d{2}$").containsMatchIn(trimmed)
    for (pattern in datePatterns) {
      try {
        val sdf = SimpleDateFormat(pattern, Locale.US).apply {
          isLenient = false
          if (!hasExplicitTz) {
            timeZone = TimeZone.getTimeZone("GMT$defaultTzOffset")
          }
        }
        val date = sdf.parse(trimmed)
        if (date != null) {
          val offset = if (hasExplicitTz) {
            Regex("([+-]\\d{2}:?\\d{2}|Z)$").find(trimmed)?.value ?: defaultTzOffset
          } else {
            "$defaultTzOffset (assumed)"
          }
          return Triple(date.time, offset, !hasExplicitTz)
        }
      } catch (_: Exception) {
      }
    }
    return Triple(null, "UNPARSEABLE", true)
  }

  fun normalizePhone(raw: String): String {
    val digits = raw.filter { it.isDigit() || it == '+' }
    return digits
  }

  fun isValidPhone(raw: String): Boolean {
    val digitsOnly = raw.filter { it.isDigit() }
    return digitsOnly.length in 7..15
  }

  fun isValidIp(raw: String): Boolean {
    val s = raw.trim()
    if (s.isEmpty()) return false
    val v4 = Regex("^((25[0-5]|2[0-4]\\d|[01]?\\d\\d?)\\.){3}(25[0-5]|2[0-4]\\d|[01]?\\d\\d?)$")
    val v6 = s.contains(":") && s.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' || it == ':' }
    return v4.matches(s) || v6
  }

  fun parseCdrCsv(
    sourceFile: String,
    csvText: String,
  ): Pair<List<CdrNormalizedRow>, DataQualityReport> {
    val lines = csvText.lines().filter { it.isNotBlank() }
    if (lines.size < 2) {
      return emptyList<CdrNormalizedRow>() to DataQualityReport(0, 0, 0, 0, 0, 0, 0, listOf("CSV has no data rows."))
    }
    val delim = detectDelimiter(lines.first())
    val headers = splitCsvLine(lines.first(), delim).map { it.lowercase(Locale.US) }
    val idxA = headers.indexOfFirst { it.contains("calling") || it == "a_party" || it == "from" }.takeIf { it >= 0 } ?: 0
    val idxB = headers.indexOfFirst { it.contains("called") || it == "b_party" || it == "to" }.takeIf { it >= 0 } ?: 1
    val idxType = headers.indexOfFirst { it.contains("type") || it.contains("dir") }.takeIf { it >= 0 } ?: 2
    val idxDur = headers.indexOfFirst { it.contains("dur") }.takeIf { it >= 0 } ?: 3
    val idxTs = headers.indexOfFirst { it.contains("time") || it.contains("date") || it == "ts" }.takeIf { it >= 0 } ?: 4
    val idxCell = headers.indexOfFirst { it.contains("cell") || it.contains("tower") }.takeIf { it >= 0 } ?: 5
    val idxImei = headers.indexOfFirst { it.contains("imei") }

    val parsed = mutableListOf<CdrNormalizedRow>()
    val seenFingerprints = HashSet<String>()
    var rejected = 0
    var duplicates = 0
    var missingTs = 0
    var invalidNumbers = 0
    var tzAmbiguous = 0
    val errors = mutableListOf<String>()

    for (lineIdx in 1 until lines.size) {
      val rowNo = lineIdx + 1
      val cols = splitCsvLine(lines[lineIdx], delim)
      if (cols.size <= maxOf(idxA, idxB, idxTs)) {
        rejected++
        errors += "$sourceFile:$rowNo - Too few columns (${cols.size})."
        continue
      }
      val a = normalizePhone(cols[idxA])
      val b = normalizePhone(cols[idxB])
      if (!isValidPhone(a) || !isValidPhone(b)) {
        invalidNumbers++
        rejected++
        errors += "$sourceFile:$rowNo - Invalid phone number(s): '${cols[idxA]}' -> '${cols[idxB]}'."
        continue
      }
      val rawType = cols.getOrElse(idxType) { "UNKNOWN" }.uppercase(Locale.US)
      val dur = cols.getOrElse(idxDur) { "0" }.toLongOrNull() ?: 0L
      val rawTs = cols[idxTs]
      val (utcMs, tzOff, tzAmb) = parseTimestamp(rawTs)
      if (utcMs == null) missingTs++
      if (tzAmb) tzAmbiguous++

      val fp = "$a|$b|$rawType|$dur|$rawTs"
      if (!seenFingerprints.add(fp)) duplicates++

      parsed += CdrNormalizedRow(
        sourceFile = sourceFile,
        rowNo = rowNo,
        callingNumber = a,
        calledNumber = b,
        callType = rawType,
        durationSec = dur.coerceAtLeast(0L),
        tsUtcMillis = utcMs,
        tsOriginal = rawTs,
        tzOffset = tzOff,
        cellId = cols.getOrElse(idxCell) { "UNSPECIFIED" },
        imei = if (idxImei >= 0) cols.getOrElse(idxImei) { "" } else "",
      )
    }

    return parsed to DataQualityReport(
      totalRows = lines.size - 1,
      parsedRows = parsed.size,
      rejectedRows = rejected,
      duplicateRows = duplicates,
      missingTimestampRows = missingTs,
      invalidNumberRows = invalidNumbers,
      timezoneAmbiguityCount = tzAmbiguous,
      rowErrors = errors,
    )
  }

  fun parseIpdrCsv(
    sourceFile: String,
    csvText: String,
  ): Pair<List<IpdrNormalizedRow>, DataQualityReport> {
    val lines = csvText.lines().filter { it.isNotBlank() }
    if (lines.size < 2) {
      return emptyList<IpdrNormalizedRow>() to DataQualityReport(0, 0, 0, 0, 0, 0, 0, listOf("CSV has no data rows."))
    }
    val delim = detectDelimiter(lines.first())
    val headers = splitCsvLine(lines.first(), delim).map { it.lowercase(Locale.US) }
    val idxSub = headers.indexOfFirst { it.contains("sub") || it.contains("user") || it.contains("msisdn") }.takeIf { it >= 0 } ?: 0
    val idxSrcIp = headers.indexOfFirst { it.contains("src_ip") || it.contains("public_ip") || it.contains("source_ip") }.takeIf { it >= 0 } ?: 1
    val idxSrcPort = headers.indexOfFirst { it.contains("src_port") || it.contains("translated_port") }.takeIf { it >= 0 } ?: 2
    val idxDstIp = headers.indexOfFirst { it.contains("dst_ip") || it.contains("dest_ip") }.takeIf { it >= 0 } ?: 3
    val idxDstPort = headers.indexOfFirst { it.contains("dst_port") || it.contains("dest_port") }.takeIf { it >= 0 } ?: 4
    val idxProto = headers.indexOfFirst { it.contains("proto") }.takeIf { it >= 0 } ?: 5
    val idxBytes = headers.indexOfFirst { it.contains("byte") || it.contains("vol") }.takeIf { it >= 0 } ?: 6
    val idxTs = headers.indexOfFirst { it.contains("time") || it.contains("start") || it == "ts" }.takeIf { it >= 0 } ?: 7

    val parsed = mutableListOf<IpdrNormalizedRow>()
    var rejected = 0
    var missingTs = 0
    var tzAmbiguous = 0
    val errors = mutableListOf<String>()

    for (lineIdx in 1 until lines.size) {
      val rowNo = lineIdx + 1
      val cols = splitCsvLine(lines[lineIdx], delim)
      if (cols.size <= maxOf(idxSub, idxSrcIp, idxDstIp, idxTs)) {
        rejected++
        errors += "$sourceFile:$rowNo - Too few columns."
        continue
      }
      val srcIp = cols[idxSrcIp].trim()
      val dstIp = cols[idxDstIp].trim()
      if (!isValidIp(srcIp) || !isValidIp(dstIp)) {
        rejected++
        errors += "$sourceFile:$rowNo - Invalid IP format ($srcIp -> $dstIp)."
        continue
      }
      val srcPort = cols.getOrElse(idxSrcPort) { "" }.toIntOrNull()
      val dstPort = cols.getOrElse(idxDstPort) { "" }.toIntOrNull()
      val (utcMs, tzOff, tzAmb) = parseTimestamp(cols[idxTs])
      if (utcMs == null) missingTs++
      if (tzAmb) tzAmbiguous++

      val limitReasons = mutableListOf<String>()
      if (srcPort == null) limitReasons += "Missing translated source port (CGNAT attribution ambiguous)"
      if (tzAmb) limitReasons += "Timezone offset assumed"

      parsed += IpdrNormalizedRow(
        sourceFile = sourceFile,
        rowNo = rowNo,
        subscriberId = cols[idxSub],
        sourceIp = srcIp,
        translatedPort = srcPort,
        destIp = dstIp,
        destPort = dstPort,
        protocol = cols.getOrElse(idxProto) { "TCP" }.uppercase(Locale.US),
        bytesTransferred = cols.getOrElse(idxBytes) { "0" }.toLongOrNull() ?: 0L,
        tsUtcMillis = utcMs,
        tsOriginal = cols[idxTs],
        tzOffset = tzOff,
        attributionLimitation = limitReasons.takeIf { it.isNotEmpty() }?.joinToString("; "),
      )
    }

    return parsed to DataQualityReport(
      totalRows = lines.size - 1,
      parsedRows = parsed.size,
      rejectedRows = rejected,
      duplicateRows = 0,
      missingTimestampRows = missingTs,
      invalidNumberRows = 0,
      timezoneAmbiguityCount = tzAmbiguous,
      rowErrors = errors,
    )
  }

  fun parseTowerReferenceCsv(csvText: String): Map<String, TowerReference> {
    val lines = csvText.lines().filter { it.isNotBlank() }
    if (lines.size < 2) return emptyMap()
    val delim = detectDelimiter(lines.first())
    val map = mutableMapOf<String, TowerReference>()
    for (i in 1 until lines.size) {
      val cols = splitCsvLine(lines[i], delim)
      if (cols.size < 4) continue
      val cellId = cols[0].trim()
      map[cellId] = TowerReference(
        cellId = cellId,
        lacOrTac = cols.getOrElse(1) { "" },
        sector = cols.getOrElse(2) { "" },
        areaLabel = cols.getOrElse(3) { "Mapped Sector" },
        lat = cols.getOrNull(4)?.toDoubleOrNull(),
        lon = cols.getOrNull(5)?.toDoubleOrNull(),
        approxRadiusM = cols.getOrNull(6)?.toIntOrNull() ?: 1500,
        provider = cols.getOrElse(7) { "Provider Ref" },
      )
    }
    return map
  }
}

object ForensicAnalyzers {

  fun analyzeCdr(rows: List<CdrNormalizedRow>, highFreqThreshold: Int = 5): CdrAnalysisResult {
    val hourly = IntArray(24)
    val byCounterparty = mutableMapOf<String, MutableList<CdrNormalizedRow>>()
    val contactsPerCalling = mutableMapOf<String, MutableSet<String>>()

    var totalDur = 0L
    var missed = 0

    for (r in rows) {
      totalDur += r.durationSec
      if (r.callType.contains("MISSED") || r.durationSec == 0L) missed++
      byCounterparty.getOrPut(r.calledNumber) { mutableListOf() }.add(r)
      contactsPerCalling.getOrPut(r.callingNumber) { mutableSetOf() }.add(r.calledNumber)

      if (r.tsUtcMillis != null) {
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = r.tsUtcMillis }
        hourly[cal.get(Calendar.HOUR_OF_DAY)]++
      }
    }

    val summaries = byCounterparty.entries.map { (num, list) ->
      val times = list.mapNotNull { it.tsUtcMillis }
      CdrContactSummary(
        number = num,
        totalCalls = list.size,
        incomingCount = list.count { it.callType.contains("IN") },
        outgoingCount = list.count { it.callType.contains("OUT") },
        missedCount = list.count { it.callType.contains("MISSED") || it.durationSec == 0L },
        totalDurationSec = list.sumOf { it.durationSec },
        firstInteractionMs = times.minOrNull(),
        lastInteractionMs = times.maxOrNull(),
        sourceRows = list.map { "${it.sourceFile}:${it.rowNo}" },
      )
    }.sortedByDescending { it.totalCalls }

    val common = if (contactsPerCalling.size >= 2) {
      contactsPerCalling.values.reduce { acc, set -> acc.intersect(set).toMutableSet() }.toList()
    } else emptyList()

    val flags = mutableListOf<AnomalyFlag>()
    summaries.filter { it.totalCalls >= highFreqThreshold }.forEach { s ->
      flags += AnomalyFlag(
        ruleName = "HIGH_FREQUENCY_CONTACT",
        threshold = ">= $highFreqThreshold interactions",
        observedValue = "${s.totalCalls} calls with ${s.number}",
        cautionKey = "HIGH_CALL_FREQUENCY",
        sourceRows = s.sourceRows,
      )
    }

    return CdrAnalysisResult(
      totalRecords = rows.size,
      totalDurationSec = totalDur,
      missedCount = missed,
      contactSummaries = summaries,
      hourlyDistribution = hourly,
      commonContactsBetweenTargets = common,
      anomalyFlags = flags,
    )
  }

  fun analyzeIpdr(rows: List<IpdrNormalizedRow>): IpdrAnalysisResult {
    val missingPorts = rows.count { it.translatedPort == null }
    val ambTz = rows.count { it.tzOffset.contains("assumed") || it.tzOffset == "MISSING" || it.tzOffset == "UNPARSEABLE" }
    val topDest = rows.groupingBy { it.destIp }.eachCount()
      .entries.sortedByDescending { it.value }.map { it.key to it.value }
    val protos = rows.groupingBy { it.protocol }.eachCount()
    val limits = mutableListOf<String>()
    if (missingPorts > 0) {
      limits += "$missingPorts session(s) lack translated CGNAT source port — individual subscriber attribution cannot be established from IP alone."
    }
    if (ambTz > 0) {
      limits += "$ambTz session(s) have assumed or missing timezone offset."
    }
    limits += CautionLibrary.cautions.getValue("IP_MATCH")
    return IpdrAnalysisResult(
      totalSessions = rows.size,
      totalBytes = rows.sumOf { it.bytesTransferred },
      missingPortCount = missingPorts,
      ambiguousTzCount = ambTz,
      topDestinations = topDest,
      protocolCounts = protos,
      limitations = limits,
    )
  }

  fun mapCellSites(
    cdrRows: List<CdrNormalizedRow>,
    towerRef: Map<String, TowerReference>,
  ): List<CellSiteEvent> {
    return cdrRows.map { r ->
      CellSiteEvent(
        sourceFile = r.sourceFile,
        rowNo = r.rowNo,
        identifier = r.callingNumber,
        cellId = r.cellId,
        tsUtcMillis = r.tsUtcMillis,
        tsOriginal = r.tsOriginal,
        mappedTower = towerRef[r.cellId],
      )
    }
  }

  fun buildCorrelationTimeline(
    cdrRows: List<CdrNormalizedRow>,
    ipdrRows: List<IpdrNormalizedRow>,
    towerRef: Map<String, TowerReference>,
  ): List<CorrelationTimelineItem> {
    val items = mutableListOf<CorrelationTimelineItem>()
    for (r in cdrRows) {
      val ts = r.tsUtcMillis ?: continue
      val tower = towerRef[r.cellId]?.areaLabel ?: "UNMAPPED (${r.cellId})"
      items += CorrelationTimelineItem(
        tsUtcMillis = ts,
        tsDisplay = r.tsOriginal,
        sourceKind = "CDR",
        summary = "${r.callingNumber} -> ${r.calledNumber} (${r.callType}, ${r.durationSec}s) @ $tower",
        sourceRef = "${r.sourceFile}:${r.rowNo}",
        clockOrTzWarning = if (r.tzOffset.contains("assumed")) "TZ assumed (${r.tzOffset})" else null,
      )
    }
    for (r in ipdrRows) {
      val ts = r.tsUtcMillis ?: continue
      items += CorrelationTimelineItem(
        tsUtcMillis = ts,
        tsDisplay = r.tsOriginal,
        sourceKind = "IPDR",
        summary = "${r.subscriberId} (${r.sourceIp}:${r.translatedPort ?: "?"}) -> ${r.destIp}:${r.destPort ?: "?"} [${r.protocol}, ${r.bytesTransferred} B]",
        sourceRef = "${r.sourceFile}:${r.rowNo}",
        clockOrTzWarning = r.attributionLimitation,
      )
    }
    return items.sortedBy { it.tsUtcMillis }
  }
}

/**
 * Rule R12 compliant strictly synthetic test fixtures for offline evaluation.
 */
object SyntheticForensicFixtures {
  val sampleCdrCsv = """
    calling_number,called_number,call_type,duration_sec,timestamp,cell_id,imei
    +919000000101,+919000000202,OUTGOING,145,2026-12-10T09:15:00+05:30,CELL_SYN_01,350000000000101
    +919000000101,+919000000202,INCOMING,62,2026-12-10T09:42:10+05:30,CELL_SYN_01,350000000000101
    +919000000101,+919000000303,MISSED,0,2026-12-10T11:05:30+05:30,CELL_SYN_02,350000000000101
    +919000000101,+919000000202,OUTGOING,310,2026-12-10T14:20:00+05:30,CELL_SYN_02,350000000000101
    +919000000101,+919000000202,OUTGOING,90,2026-12-10T18:45:00+05:30,CELL_SYN_99,350000000000101
    +919000000101,+919000000202,INCOMING,180,2026-12-10T21:10:00+05:30,CELL_SYN_01,350000000000101
    +919000000404,+919000000202,OUTGOING,55,2026-12-10T21:12:00+05:30,CELL_SYN_01,350000000000404
  """.trimIndent()

  val sampleIpdrCsv = """
    subscriber_id,src_ip,src_port,dst_ip,dst_port,protocol,bytes,timestamp
    SYN_SUB_01,198.51.100.14,44102,203.0.113.50,443,TCP,128400,2026-12-10T09:16:00+05:30
    SYN_SUB_01,198.51.100.14,,203.0.113.77,80,TCP,42000,2026-12-10T14:22:00
    SYN_SUB_01,198.51.100.14,44890,203.0.113.50,443,UDP,95200,2026-12-10T18:50:00+05:30
  """.trimIndent()

  val sampleTowerRefCsv = """
    cell_id,lac_tac,sector,area_label,lat,lon,radius_m,provider
    CELL_SYN_01,LAC_401,S1,Synthetic Sector North,19.0760,72.8777,1500,SynthTel
    CELL_SYN_02,LAC_401,S2,Synthetic Sector Market,19.0820,72.8850,1800,SynthTel
  """.trimIndent()
}
