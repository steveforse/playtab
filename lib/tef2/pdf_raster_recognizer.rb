# frozen_string_literal: true

require "fileutils"
require "tmpdir"
require "vips"

require "tef2/pdf_command"

module Tef2
  # Recognizes scanned tablature PDFs by rendering each page and recovering the
  # staff geometry and fret digits from the raster image. The score assembly,
  # rhythm inference, and MusicXML mapping live in PdfRecognizer so raster and
  # selectable-text imports produce the same score shape.
  class PdfRasterRecognizer < PdfRecognizer
    Error = PdfRecognizer::Error

    DPI = 300
    LETTER_WIDTH_POINTS = 612.0
    OVERSIZED_PAGE_RATIO = 1.3
    # Scans are straightened when their staff lines lean by more than this
    # (degrees); a larger lean than MAX_SKEW is not a skewed scan.
    SKEW_TOLERANCE = 0.2
    MAX_SKEW = 8
    # A lean up to this (degrees) is taken as none without ImageMagick's measure.
    DESKEW_GATE = 0.1
    # The page is shrunk by this factor before its lean is measured.
    DESKEW_SHRINK = 8
    DARK_PIXEL = 180
    STAFF_PIXEL = 220
    OCR_PIXEL = 150
    GRAY_OCR_PIXEL = 130
    MIN_STAFF_COVERAGE = 0.12
    # A final staff of two measures is about a fifth of the page width.
    MIN_STAFF_WIDTH_RATIO = 0.2
    MIN_LINE_RUN_RATIO = 0.30
    LINE_BRIDGE_PX = 40
    # Fret digits blank the staff line around them, so on a dense line the
    # longest unbroken stretch can be short. Used when it finds more staves;
    # five evenly spaced rows are still required.
    RELAXED_LINE_RUN_RATIO = 0.05
    # Stems and beams at 300 DPI: a stem hangs at least RASTER_STEM_MIN_PX
    # below the staff, a beam row spans RASTER_BEAM_EXTENT_PX across it.
    RASTER_STEM_MIN_PX = 20
    RASTER_BEAM_EXTENT_PX = 10
    RASTER_RUN_LIMIT_PX = 40
    RASTER_STEM_START_PX = 30
    RASTER_BEAM_GAP_PX = 3
    RASTER_STAFF_EDGE_PX = 3
    RASTER_HALF_STUB_PX = 20
    MAX_COMPONENT_WIDTH = 35
    MIN_COMPONENT_HEIGHT = 7
    MAX_COMPONENT_HEIGHT = 42
    MIN_COMPONENT_AREA = 8
    MIN_OCR_CONFIDENCE = 45
    # Glyphs read per Tesseract call.
    OCR_BATCH = 100
    # Chord names and section labels read with less confidence are dropped.
    CONFIDENT_TEXT = 80
    # Words closer than this (PDF points) read as one phrase.
    PHRASE_GAP = 6
    # Digits read with less confidence than this are flagged for review.
    CONFIDENT_OCR = 85
    MAX_FRET = 24
    # Smallest ink area (pixels) of a glyph that OCR left unread and that is
    # still taken as a fret 0 (see unread_small_zero?).
    UNREAD_ZERO_MIN_AREA = 200
    # Smallest hole (pixels) that counts in an unread glyph's ring test.
    UNREAD_ZERO_HOLE_PX = 12
    UNREAD_RING_MIN_AREA = 150
    # How far a small ring's centre may sit from a string line (pixels).
    UNREAD_ZERO_LINE_PX = 5
    # Share of the glyph's width that its bottom rows must not fill to be a 1.
    UNREAD_ONE_BASE_RATIO = 0.7
    # Chord-diagram grids, in PDF points: fret bars 8-24 pt wide, string bars
    # 18-30 pt tall, bars 3-8 pt apart, dots 1.5-6 pt across. The chord name is
    # read from the band 2-16 pt above the grid.
    DIAGRAM_BAR_PT = [ 8, 24 ]
    DIAGRAM_RISE_PT = [ 18, 30 ]
    DIAGRAM_SPACING_PT = [ 3, 8 ]
    # A barre bar sits between two fret bars, so a stack may skip that gap.
    DIAGRAM_CHAIN_PT = 20
    DIAGRAM_DOT_PT = [ 1.5, 6 ]
    DIAGRAM_DOT_TOP_PT = 6.5
    # The open-string marker is a ring: its top and bottom arcs are separate
    # rows of ink with the marker's own height between them.
    DIAGRAM_MERGE_GAP = 14
    DIAGRAM_DOT_CENTER_PT = 8
    DIAGRAM_DOT_COLUMN_PT = 1.4
    DIAGRAM_EDGE_PT = 2
    DIAGRAM_EDGE_PIXELS = 2
    DIAGRAM_BAR_ROW_GAP = 2
    # A bar joins a stack when it covers this fraction of the stack's width.
    DIAGRAM_BAR_OVERLAP_RATIO = 0.75
    # The barre is drawn as a bar whose outline is one row thick at the top and
    # bottom; the shared detector reads those two edges as the fret boundaries
    # the vector's stroked barre rect gives it.
    DIAGRAM_BAR_EDGE_ROWS = 2
    DIAGRAM_BAR_EDGE_GAP_PT = 0.4
    DIAGRAM_BAR_BORDER_ROWS = 3
    DIAGRAM_LABEL_PT = [ 2, 16 ]
    DIAGRAM_LABEL_SIDE_PT = 14
    DIAGRAM_LABEL_TILE_PT = [ 60, 16 ]
    DIAGRAM_LABEL_TARGET_ROWS = 28
    DIAGRAM_LABEL_SCALE = 2
    DIAGRAM_LABEL_DUPLICATE_PT = 12
    # Tesseract reads a stacked atlas as one text block; a blank gap between
    # the tiles keeps each label its own line.
    DIAGRAM_LABEL_TILE_GAP_ROWS = 14
    # The label band is cropped to the diagram's own label, so words are kept
    # whatever Tesseract scores them: the chord-name shape is what validates
    # the joined text. TablEdit prints these labels around 6 pt, where the
    # per-word score is unreliable (the C of "C Maj" reads at 0).
    DIAGRAM_LABEL_WORD_CONFIDENCE = 0
    # The chord-name endings TablEdit prints under a diagram, used only to
    # repair a label that is one character from a valid name.
    DIAGRAM_SUFFIXES = [ "Maj", "Min", "maj", "min", "major", "minor", "m", "M", "dim", "aug",
                         "sus2", "sus4", "sus", "7", "maj7", "min7", "m7", "dim7", "aug7" ].freeze
    # The accidental between a root and its suffix is told apart by its ink:
    # a flat has a tall stem down its left side, a sharp has two bars across.
    ACCIDENTAL_STEM_RATIO = 0.6
    ACCIDENTAL_BAR_RATIO = 0.7
    DIAGRAM_SUFFIX_SLACK_COLUMNS = 2
    # The misreads of a flat or sharp after a root letter. "j" is left out: it
    # is the start of "Maj", which a root can carry on its own.
    DIAGRAM_ROOT_GLYPH = /\A[A-Ga-g][itlLhé|!]\z/
    DIAGRAM_SUFFIX_WORD = /\A(?:Maj|Min|maj|min|M|m|dim|aug|sus)/i
    # A root and its suffix printed as one word: there is no sign to read.
    DIAGRAM_MERGED_WORD = /\A[A-Ga-g][#b]?(?:Maj|Min|maj|min|M|m|dim|aug|sus)/i
    MAX_DIAGRAM_GRIDS = 12
    DIAGRAM_MIN_STRINGS = 4
    # Runs of pixels darker than DARK_PIXEL, for scanning a row in one pass.
    RASTER_INK = /[\x00-\xB3]+/n

    # The page size a scan needs from a PDF page (the page object itself does
    # not cross a process boundary).
    PageSize = Struct.new(:width, :height)

    def self.recognize(data, filename: "")
      new.recognize(data, filename: filename)
    end

    def recognize(data, filename: "")
      send(:validate_upload!, data)
      reader = send(:read_pdf, data)
      raise Error, "PDF page count is outside the supported range." unless reader.page_count.between?(1, MAX_PAGES)
      raise Error, "Raster PDF recognition requires pdftoppm and Tesseract." unless commands_available?

      PdfCommand.within_deadline do
        Dir.mktmpdir("playtab-pdf-raster") do |directory|
          pdf_path = File.join(directory, "source.pdf")
          File.binwrite(pdf_path, data)

          pages = read_pages(reader, pdf_path, directory)
          systems = pages.flat_map { |page| page[:systems] }
          raise Error, "No five-line tablature systems were found in the raster PDF." if systems.empty?

          systems.sort_by! { |system| [ system[:page], -system[:top] ] }
          time_signature = pages.filter_map { |page| page[:time_signature] }.first || { numerator: 4, denominator: 4 }
          score = send(:build_score, pages, systems, filename, time_signature: time_signature, raster: true)
          apply_raster_metadata_fallbacks(score, pages, systems)
        end
      end
    rescue Error
      raise
    rescue StandardError => e
      raise Error, "Raster PDF recognition failed: #{e.message}", cause: e
    end

    private

    def commands_available?
      system("which pdftoppm > /dev/null 2>&1", exception: false) &&
        system("which tesseract > /dev/null 2>&1", exception: false)
    end

    # The resolution that gives a page the pixel scale of a letter sheet at
    # DPI. The sheet's width is its shorter side: a rotated page reports its
    # long side first. Only clearly oversized pages (Qt and macOS exports of
    # 26898, 26899 and 27009 are about 2480 pt wide) are rescaled, so a page a
    # little over letter size keeps DPI.
    def render_dpi(sheet_points)
      sheet = [ sheet_points.to_f, 0.0 ].max
      return DPI if sheet_points.nil? || sheet <= LETTER_WIDTH_POINTS * OVERSIZED_PAGE_RATIO

      (DPI * LETTER_WIDTH_POINTS / sheet_points.to_f).round
    end

    # Renders one page to a PNG, straightened, and returns its path. Each page
    # is rendered by its own worker, so the renders overlap as well.
    def render_page(pdf_path, directory, page_number, sheet_points = nil)
      prefix = File.join(directory, "page-#{page_number}")
      _output, error, status = PdfCommand.capture3(
        "pdftoppm", "-png", "-r", render_dpi(sheet_points).to_s, "-f", page_number.to_s, "-l", page_number.to_s, pdf_path, prefix
      )
      # pdftoppm zero-pads the page number to the document's page count
      # ("-01" in an 11-page PDF), so the written name is not predictable.
      path = Dir.glob("#{prefix}-*.png").first
      unless status.success? && path && File.file?(path)
        raise Error, "The PDF pages could not be rasterized#{": #{error.strip}" unless error.to_s.strip.empty?}."
      end

      deskew_page(path)
      path
    end

    # The lean of a page's staff lines, in degrees, from the row profile of a
    # small copy of the page: the angle whose rotated profile has the most
    # spread has its lines level. A coarse search over the whole correction
    # range is refined around its best angle. Ties go to the smallest lean.
    def estimated_skew(path)
      # Ink is marked before the page is shrunk, so a thin line keeps its share
      # of the average instead of vanishing into the light around it.
      gray = Vips::Image.new_from_file(path, access: :sequential).colourspace(:b_w)
      ink = (gray < DARK_PIXEL).ifthenelse(1.0, 0.0).cast(:float).shrink(DESKEW_SHRINK, DESKEW_SHRINK).copy_memory
      center = [ ink.width / 2.0, ink.height / 2.0 ]
      coarse = (-MAX_SKEW.to_f).step(MAX_SKEW.to_f, 0.5).to_a.sort_by(&:abs)
                               .max_by { |angle| profile_spread(ink, center, angle) }
      (coarse - 0.5).step(coarse + 0.5, 0.05).to_a.sort_by(&:abs)
                    .max_by { |angle| profile_spread(ink, center, angle) }
    end

    # The variance of the row sums of ink after rotating it by an angle about
    # the centre (degrees).
    def profile_spread(ink, center, angle)
      radians = angle * Math::PI / 180.0
      cos = Math.cos(radians)
      sin = Math.sin(radians)
      rotated = ink.affine(
        [ cos, -sin, sin, cos ], idx: -center[0], idy: -center[1], odx: center[0], ody: center[1],
        oarea: [ 0, 0, ink.width, ink.height ], background: [ 0.0 ]
      )
      rows = rotated.project.last.cast(:double).write_to_memory.unpack("E*")
      mean = rows.sum / rows.length
      rows.sum { |value| (value - mean)**2 } / rows.length
    end

    # Straightens a scanned page whose staff lines lean, keeping its size so
    # page coordinates still map. Without ImageMagick the page is used as is.
    # Returns the correction applied, in degrees.
    def deskew_page(path)
      return 0.0 unless system("which magick > /dev/null 2>&1", exception: false)
      # Most pages lean by less than a tenth of a degree. Measuring that here is
      # much cheaper than ImageMagick's measure, which is only run for a lean
      # that could matter.
      return 0.0 if estimated_skew(path).abs <= DESKEW_GATE

      output, _error, status = PdfCommand.capture3("magick", path, "-format", "%w %h ", "-write", "info:", "-deskew", "40%", "-format", "%[deskew:angle]", "info:")
      return 0.0 unless status.success?

      width, height, angle = output.split.map(&:to_f)
      return 0.0 if angle.abs < SKEW_TOLERANCE || angle.abs > MAX_SKEW

      _output, _error, status = PdfCommand.capture3("magick", path, "-background", "white", "-deskew", "40%", "+repage",
        "-gravity", "center", "-extent", "#{width.to_i}x#{height.to_i}", "-alpha", "off", "-depth", "8", path)
      status.success? ? angle : 0.0
    end

    # Reads every page in three rounds, each round a set of forked workers.
    # libvips' thread pool does not survive fork, so a process that has used it
    # must not fork again. The parent never runs libvips, the first round's
    # workers only read their page, and the other two rounds' workers are leaves.
    def read_pages(reader, pdf_path, directory)
      scans = PdfCommand.parallel_map(reader.pages.to_a) do |page, page_index|
        PdfCommand.check_deadline!
        image_path = render_page(pdf_path, directory, page_index + 1, [ page.width, page.height ].min)
        size = PageSize.new(page.width, page.height)
        work = File.join(directory, "page-#{page_index + 1}-work")
        FileUtils.mkdir_p(work)
        clone.send(:scan_page, image_path, size, page_index, work)
      end
      pairs = scan_groups(scans)
      systems = PdfCommand.parallel_map(pairs) do |(page_index, group_index)|
        PdfCommand.check_deadline!
        scan = scans[page_index]
        system_directory = File.join(scan[:directory], "system-#{group_index + 1}")
        FileUtils.mkdir_p(system_directory)
        clone.send(:build_scanned_system, scan, page_index, group_index, system_directory)
      end
      built = scans.each_index.map do |page_index|
        pairs.each_index.filter_map { |index| systems[index] if pairs[index].first == page_index }
      end
      PdfCommand.parallel_map(scans.each_index.to_a) do |page_index|
        clone.send(:finish_page, scans[page_index], built[page_index])
      end
    end

    # A page's pixels, staff lines and words: everything read before its systems.
    def scan_page(image_path, size, page_index, directory)
      image = Vips::Image.new_from_file(image_path, access: :random)
      scale_x = size.width.to_f / image.width
      scale_y = size.height.to_f / image.height
      gray = image.colourspace(:b_w)
      pixels = gray.write_to_memory
      # The words are read by Tesseract in another process while the staff lines
      # are found in Ruby.
      words = PdfCommand.background { page_texts(image_path, size, scale_x, scale_y) }
      staff_threshold, groups = staff_groups_for_page(pixels, gray.width, gray.height)
      texts = words.value
      { page: size, page_index: page_index, directory: directory, pixels: pixels, width: gray.width,
        height: gray.height, scale_x: scale_x, scale_y: scale_y, staff_threshold: staff_threshold,
        groups: groups, texts: texts }
    end

    # The (page, staff) pairs that make up the scan's systems, in page order.
    def scan_groups(scans)
      scans.each_with_index.flat_map do |scan, page_index|
        scan[:groups].each_index.map { |group_index| [ page_index, group_index ] }
      end
    end

    def build_scanned_system(scan, page_index, group_index, directory)
      build_system(
        scan[:pixels], scan[:width], scan[:height], scan[:page], page_index, scan[:groups][group_index],
        scan[:scale_x], scan[:scale_y], scan[:texts], directory,
        staff_threshold: scan[:staff_threshold],
        ocr_threshold: scan[:staff_threshold] == STAFF_PIXEL ? GRAY_OCR_PIXEL : OCR_PIXEL
      )
    end

    # The page's result once its systems are read: chord diagrams and the time
    # signature, which need the systems and the page's pixels.
    def finish_page(scan, systems)
      pixels = scan[:pixels]
      chord_diagrams = raster_chord_diagrams(
        pixels, scan[:width], scan[:height], scan[:page], scan[:scale_x], scan[:scale_y], scan[:texts],
        directory: scan[:directory]
      )
      raster_time_signature = detect_raster_time_signature(pixels, scan[:width], systems.first, scan[:directory])
      align_first_raster_measure(systems.first) if raster_time_signature

      {
        texts: scan[:texts],
        systems: systems,
        time_signature: detect_time_signature(systems) || raster_time_signature,
        raster_chord_diagrams: chord_diagrams,
        segments: [],
        curve_boxes: []
      }
    end

    # Picks the darkness threshold that finds staves with long unbroken
    # lines, then accepts broken lines at that threshold if they add staves.
    def staff_groups_for_page(pixels, width, height)
      [ DARK_PIXEL, STAFF_PIXEL ].each do |threshold|
        groups = staff_groups(horizontal_line_candidates(pixels, width, height, threshold))
        next if groups.empty?

        relaxed = staff_groups(horizontal_line_candidates(pixels, width, height, threshold, RELAXED_LINE_RUN_RATIO))
        return [ threshold, merge_staff_groups(groups, relaxed) ]
      end
      [ DARK_PIXEL, staff_groups(horizontal_line_candidates(pixels, width, height, DARK_PIXEL, RELAXED_LINE_RUN_RATIO)) ]
    end

    # The pass with more staves is used, plus any staff the other pass found
    # over lines the chosen one does not cover, so one pass cannot hide a staff.
    def merge_staff_groups(groups, relaxed)
      preferred, other = relaxed.length > groups.length ? [ relaxed, groups ] : [ groups, relaxed ]
      extra = other.reject do |group|
        preferred.any? { |staff| group.first[:y] <= staff.last[:y] && staff.first[:y] <= group.last[:y] }
      end
      (preferred + extra).sort_by { |staff| staff.first[:y] }
    end

    def horizontal_line_candidates(pixels, width, height, threshold = DARK_PIXEL, run_ratio = MIN_LINE_RUN_RATIO)
      ink = INK_PATTERNS[threshold]
      candidates = []
      (0...height).each do |y|
        count, longest = line_ink(pixels.byteslice(y * width, width), ink)
        next unless count >= width * MIN_STAFF_COVERAGE
        next unless longest >= width * run_ratio

        candidates << { y: y, x0: 0, x1: width - 1 }
      end
      group_rows(candidates)
    end

    # Runs of pixels darker than a threshold, as a regexp: one match per run
    # of ink, so a row is scanned in C rather than pixel by pixel.
    INK_PATTERNS = Hash.new do |patterns, threshold|
      patterns[threshold] = Regexp.new(format("[\\x00-\\x%02X]+", threshold - 1), Regexp::NOENCODING)
    end

    # The dark pixel count and the longest run of a row. A run keeps going
    # across gaps of up to LINE_BRIDGE_PX, and the gap counts toward its length,
    # so the same pixels give the same numbers as a pixel-by-pixel scan.
    def line_ink(row, ink)
      count = 0
      longest = 0
      run = 0
      last_ink = nil
      position = 0
      while (match = ink.match(row, position))
        first, after = match.offset(0)
        count += after - first
        run = last_ink && first - last_ink <= LINE_BRIDGE_PX ? run + (first - last_ink) : 1
        # Each further pixel of the same run adds one to the run's length.
        run += after - 1 - first
        longest = run if run > longest
        last_ink = after - 1
        position = after
      end
      [ count, longest ]
    end

    def group_rows(candidates)
      candidates.each_with_object([]) do |candidate, groups|
        if groups.last && candidate[:y] - groups.last.last[:y] <= 3
          groups.last << candidate
        else
          groups << [ candidate ]
        end
      end.map do |group|
        group.first.merge(
          y: group.sum { |item| item[:y] }.fdiv(group.length).round,
          x0: group.map { |item| item[:x0] }.min,
          x1: group.map { |item| item[:x1] }.max
        )
      end
    end

    def staff_groups(lines)
      groups = []
      index = 0
      while index <= lines.length - 5
        candidate = lines[index, 5]
        gaps = candidate.each_cons(2).map { |first, second| second[:y] - first[:y] }
        if gaps.all? { |gap| gap.between?(8, 45) } && gaps.max - gaps.min <= 8
          groups << candidate
          index += 5
        else
          index += 1
        end
      end
      groups
    end

    def build_system(pixels, width, height, page, page_index, line_group, scale_x, scale_y, texts, directory,
                     staff_threshold: DARK_PIXEL, ocr_threshold: OCR_PIXEL)
      line_pixels = line_group.map { |line| line[:y] }
      pixel_top = line_pixels.first
      pixel_bottom = line_pixels.last
      x0, x1 = horizontal_extent(pixels, width, line_pixels, staff_threshold)
      return if x1 - x0 < width * MIN_STAFF_WIDTH_RATIO

      boundary_clusters = raster_boundary_clusters(
        pixels, width, height, pixel_top, pixel_bottom, x0, x1, line_pixels
      )
      bars = boundary_clusters.map { |cluster| cluster.sum.fdiv(cluster.length) }
      return if bars.length < 2

      bars_in_points = bars.map { |x| x * scale_x }
      top = page.height - pixel_bottom * scale_y
      bottom = page.height - pixel_top * scale_y
      system = {
        page: page_index,
        top: top,
        bottom: bottom,
        bars: bars_in_points,
        pixel_x0: x0,
        pixel_line_pixels: line_pixels,
        repeat_barlines: raster_repeat_barlines(pixels, width, line_pixels, boundary_clusters, scale_x),
        raster_endings: raster_ending_spans(pixels, width, pixel_top, x0, x1, bars),
        raster: true,
        page_texts: texts,
        events: [],
        silent_stems: [],
        segments: [],
        curve_boxes: [],
        texts: texts,
        time_signature_changes: {}
      }
      # The technique labels are read by Tesseract in another process while the
      # events are read; the events need them only once they are read.
      technique_read = PdfCommand.background do
        raster_technique_texts(
          pixels, width, height, x0, x1, pixel_top, page, scale_x, scale_y, directory,
          ocr_threshold: ocr_threshold
        )
      end
      system[:events] = raster_events(
        pixels, width, height, x0, x1, pixel_top, pixel_bottom,
        line_pixels, bars, page, scale_x, scale_y, directory, texts: texts, technique_read: technique_read,
        ocr_threshold: ocr_threshold
      )
      raster_beam_counts!(system[:events], pixels, width, height, pixel_bottom, scale_x)
      raster_technique_texts = technique_read.value
      raster_fingering_texts = raster_fingering_texts(
        pixels, width, height, x0, pixel_bottom, page, scale_x, scale_y
      )
      system[:raster_fingering_texts] = raster_fingering_texts
      system[:texts] = texts + raster_technique_texts + raster_fingering_texts
      return if system[:events].empty?

      system
    end

    # The staff's left and right ends. Fret digits blank the line around
    # them, so each line's longest run is extended across gaps no wider
    # than two staff spaces.
    def horizontal_extent(pixels, width, line_pixels, threshold = DARK_PIXEL)
      max_gap = (line_pixels.last - line_pixels.first) / 2
      extents = line_pixels.filter_map do |y|
        first, last = longest_run(pixels, width, y, 0, width - 1, threshold)
        first = extend_line_run(pixels, width, y, first, -1, max_gap, threshold)
        last = extend_line_run(pixels, width, y, last, 1, max_gap, threshold)
        [ first, last ]
      end
      [ extents.map(&:first).min, extents.map(&:last).max ]
    end

    # Walks from a run's end in one direction, stepping over gaps of up to
    # max_gap pixels onto further ink of the same line.
    def extend_line_run(pixels, width, y, edge, direction, max_gap, threshold)
      x = edge
      gap = 0
      loop do
        step = x + direction * (gap + 1)
        break if step.negative? || step >= width

        if pixels.getbyte(y * width + step) < threshold
          x = step
          gap = 0
        else
          gap += 1
          break if gap > max_gap
        end
      end
      x
    end

    def longest_run(pixels, width, y, first_x, last_x, threshold)
      best = [ first_x, first_x - 1 ]
      run_start = nil
      (first_x..last_x).each do |x|
        if pixels.getbyte(y * width + x) < threshold
          run_start ||= x
        elsif run_start
          best = [ run_start, x - 1 ] if x - run_start > best[1] - best[0]
          run_start = nil
        end
      end
      if run_start && last_x + 1 - run_start > best[1] - best[0]
        best = [ run_start, last_x ]
      end
      best
    end

    def raster_boundary_clusters(pixels, width, height, pixel_top, pixel_bottom, x0, x1, line_pixels)
      first_y = [ pixel_top - 6, 0 ].max
      last_y = [ pixel_bottom + 6, height - 1 ].min
      minimum_run = ((pixel_bottom - pixel_top) * 0.94).round
      candidates = (x0..x1).filter_map do |x|
        run = longest_vertical_run(pixels, width, x, first_y, last_y)
        next unless run >= minimum_run
        next unless vertical_gap_coverage(pixels, width, x, line_pixels) == line_pixels.length - 1
        next if note_stem_extension?(pixels, width, x, pixel_top, pixel_bottom)

        x
      end
      cluster_pixels(candidates, 16)
    end

    def raster_repeat_barlines(pixels, width, line_pixels, boundary_clusters, scale_x = 1)
      boundary_clusters.filter_map do |cluster|
        next unless cluster.length >= 2

        direction = if raster_repeat_dots?(pixels, width, line_pixels, cluster, side: :right)
          "forward"
        elsif raster_repeat_dots?(pixels, width, line_pixels, cluster, side: :left)
          "backward"
        end
        next unless direction

        { boundary: cluster.sum.fdiv(cluster.length) * scale_x, direction: direction }
      end
    end

    def raster_repeat_dots?(pixels, width, line_pixels, cluster, side:)
      edge = side == :left ? cluster.first : cluster.last
      range = if side == :left
        (edge - 22)..(edge - 3)
      else
        (edge + 3)..(edge + 22)
      end
      components = raster_dot_components(pixels, width, line_pixels, range)
      components.count { |component| component[:width].between?(3, 12) && component[:height].between?(3, 12) } >= 2
    end

    def raster_dot_components(pixels, width, line_pixels, x_range)
      first_x = [ x_range.begin, 0 ].max
      last_x = [ x_range.end, width - 1 ].min
      first_y = [ line_pixels.first - 4, 0 ].max
      last_y = line_pixels.last + 4
      points = {}
      (first_y..last_y).each do |y|
        next if line_pixels.any? { |line| (y - line).abs <= 4 }

        (first_x..last_x).each do |x|
          points[[ x, y ]] = true if pixels.getbyte(y * width + x) < DARK_PIXEL
        end
      end
      components = []
      until points.empty?
        start = points.keys.first
        points.delete(start)
        stack = [ start ]
        min_x = max_x = start[0]
        min_y = max_y = start[1]
        area = 0
        until stack.empty?
          x, y = stack.pop
          area += 1
          min_x = x if x < min_x
          max_x = x if x > max_x
          # Row-major discovery starts at the component's topmost row.
          max_y = y if y > max_y
          [ [ x - 1, y ], [ x + 1, y ], [ x, y - 1 ], [ x, y + 1 ] ].each do |neighbor|
            next unless points.delete(neighbor)

            stack << neighbor
          end
        end
        components << { width: max_x - min_x + 1, height: max_y - min_y + 1, area: area }
      end
      components
    end

    def raster_ending_spans(pixels, width, pixel_top, x0, x1, bars)
      first_y = [ pixel_top - 160, 0 ].max
      last_y = [ pixel_top - 8, first_y ].max
      minimum_length = (x1 - x0) * 0.18
      spans = []
      (first_y..last_y).each do |y|
        run_start = nil
        (x0..x1).each do |x|
          dark = pixels.getbyte(y * width + x) < DARK_PIXEL
          if dark
            run_start ||= x
          elsif run_start
            spans << [ run_start, x - 1 ] if x - run_start >= minimum_length
            run_start = nil
          end
        end
        spans << [ run_start, x1 ] if run_start && x1 + 1 - run_start >= minimum_length
      end
      spans.filter_map do |start_x, end_x|
        left_index = bars.each_index.min_by { |index| (bars[index] - start_x).abs }
        right_index = bars.each_index.min_by { |index| (bars[index] - end_x).abs }
        next unless (bars[left_index] - start_x).abs <= 24 && (bars[right_index] - end_x).abs <= 24
        next unless right_index > left_index

        { first_measure: left_index, last_measure: right_index - 1 }
      end.uniq.sort_by { |span| [ span[:first_measure], span[:last_measure] ] }
    end

    def note_stem_extension?(pixels, width, x, pixel_top, pixel_bottom)
      above = longest_vertical_run(pixels, width, x, [ pixel_top - 28, 0 ].max, pixel_top - 6)
      below = longest_vertical_run(pixels, width, x, pixel_bottom + 7, pixel_bottom + 28)

      above >= 5 || below >= 5
    end

    def vertical_gap_coverage(pixels, width, x, line_pixels)
      line_pixels.each_cons(2).count do |first, second|
        dark_pixels = ((first + 4)...(second - 3)).count do |y|
          pixels.getbyte(y * width + x) < DARK_PIXEL
        end
        dark_pixels > (second - first - 7) * 0.65
      end
    end

    def longest_vertical_run(pixels, width, x, first_y, last_y)
      best = run = 0
      (first_y..last_y).each do |y|
        if pixels.getbyte(y * width + x) < DARK_PIXEL
          run += 1
          best = run if run > best
        else
          run = 0
        end
      end
      best
    end

    def cluster_pixels(values, tolerance)
      values.sort.each_with_object([]) do |value, clusters|
        if clusters.last && value - clusters.last.last <= tolerance
          clusters.last << value
        else
          clusters << [ value ]
        end
      end
    end

    def raster_events(pixels, width, height, x0, x1, pixel_top, pixel_bottom, line_pixels, bars, page, scale_x, scale_y,
                      directory, texts: [], technique_read: nil, ocr_threshold: OCR_PIXEL)
      crop_y = [ pixel_top - 18, 0 ].max
      crop_bottom = [ pixel_bottom + 8, height - 1 ].min
      crop_x = x0
      crop_width = x1 - x0 + 1
      crop_height = crop_bottom - crop_y + 1
      binary = cleaned_binary(pixels, width, crop_x, crop_y, crop_width, crop_height, line_pixels, threshold: ocr_threshold)
      if ocr_threshold == GRAY_OCR_PIXEL
        @gray_raster_binary = binary
        @gray_raster_binary_width = crop_width
        @gray_raster_pixels = pixels
        @gray_raster_width = width
      end
      raw_components = connected_components(binary, crop_width, crop_height)
      raw_components = raw_components.select do |component|
        component[:width].between?(3, MAX_COMPONENT_WIDTH) &&
          component[:height].between?(MIN_COMPONENT_HEIGHT, MAX_COMPONENT_HEIGHT) &&
          component[:height].fdiv(component[:width]) <= 4.2 &&
          component[:area] >= MIN_COMPONENT_AREA
      end
      components = merge_staff_fragments(raw_components)
      glyph_groups = raster_glyph_groups(raw_components, crop_y, line_pixels, gray_scan: ocr_threshold == GRAY_OCR_PIXEL)
      # The glyph groups read does not depend on the grid's reads, so the two
      # Tesseract processes run together.
      glyph_read = PdfCommand.background do
        ocr_glyph_groups(glyph_groups, pixels, width, crop_x, line_pixels, directory, threshold: ocr_threshold)
      end
      values = ocr_components(
        components, directory, pixels, width, crop_x, crop_y, threshold: ocr_threshold,
        min_height: ((line_pixels.last - line_pixels.first) / 4.0 * 0.6).round
      )
      glyph_values = glyph_read.value
      if ocr_threshold == GRAY_OCR_PIXEL
        recover_gray_digit_values!(values, components, binary, crop_width, glyph_groups, glyph_values, crop_y, line_pixels)
      end
      items = components.each_with_index.filter_map do |component, index|
        raw_value = values[index]
        gray_zero = ocr_threshold == GRAY_OCR_PIXEL && raw_value == "6" &&
          gray_zero_shape?(component, binary, crop_width)
        gray_zero ||= %w[6 8 9].include?(raw_value) &&
          ring_zero_shape?(component, binary, crop_width, line_pixels.map { |line| line - crop_y })
        fallback_zero = (raw_value.nil? || raw_value == "8" || gray_zero) && zero_candidate?(component, crop_y, line_pixels)
        value = gray_zero ? "0" : raster_component_value(raw_value, component, crop_y, line_pixels)
        # Small marks beside the staff (slurs, stems, scraps) read as 0 when
        # OCR leaves them unread, and each false 0 shifts its measure's grid.
        if fallback_zero && unread_small_zero?(component, raw_value, binary, crop_width, line_pixels.map { |line| line - crop_y })
          # A thin, hole-free mark of a 1 is too light to be a 0; a 1 is read as one.
          value = unread_one_shape?(component, binary, crop_width) ? "1" : nil
          fallback_zero = false
        end
        # An unread letter (the H or P of a technique label) is not a 0.
        if fallback_zero && !gray_zero && raw_value.nil? &&
           technique_letter_shape?(component, binary, crop_width, line_pixels.map { |line| line - crop_y })
          value = nil
          fallback_zero = false
        end
        next unless value&.match?(/\A\d\z/)

        x = (crop_x + component[:x]) * scale_x
        y = page.height - (crop_y + component[:y] + component[:height] / 2.0) * scale_y
        { x: x, y: y, text: value, end_x: (crop_x + component[:x] + component[:width]) * scale_x,
          source: :component, fallback_zero: fallback_zero, grace: false, component: component, read_as: raw_value }
      end
      items.reject! do |item|
        item[:x] <= (crop_x + signature_margin(line_pixels)) * scale_x if signature_zone?(raw_components, crop_x, crop_y, line_pixels)
      end
      items.concat(gray_grace_items(
        components, values, glyph_groups, glyph_values, crop_x, crop_y, line_pixels, scale_x, scale_y, page,
        ocr_threshold: ocr_threshold
      )) if ocr_threshold == GRAY_OCR_PIXEL
      grace_components = items.filter_map { |item| item[:grace] ? item[:component] : nil }
      items.reject! do |item|
        component = item[:component]
        next false unless component && !item[:grace]
        next true if grace_components.any? { |grace| grace.equal?(component) }

        grace_components.any? do |grace|
          (component[:x] - grace[:x]).abs <= 10 && component[:y] > grace[:y] + 18
        end
      end
      items = merge_multi_digit_frets(items)
      items.select! { |item| item[:text].to_i.between?(0, MAX_FRET) }
      row_positions = 5.times.map { |index| page.height - (line_pixels.first + index * (line_pixels.last - line_pixels.first) / 4.0) * scale_y }
      notes = items.filter_map do |item|
        nearest = (0...5).min_by { |index| (item[:y] - row_positions[index]).abs }
        next unless (item[:y] - row_positions[nearest]).abs <= 5.5

        { x: item[:x], y: item[:y], string: nearest, fret: item[:text].to_i, dead: false, ghost: false, dotted: false,
          source: item[:source], fallback_zero: item[:fallback_zero], grace: item[:grace],
          grace_technique: item[:grace_technique], component: item[:component], uncertain: uncertain_digit?(item) }
      end
      notes.concat(raster_glyph_notes(
        raw_components, pixels, width, crop_x, crop_y, line_pixels, page, scale_x, scale_y, directory,
        existing_notes: notes, ocr_threshold: ocr_threshold, groups: glyph_groups, values: glyph_values
      ))
      notes = deduplicate_raster_notes(notes)
      if ocr_threshold == GRAY_OCR_PIXEL
        recover_gray_slide_origins!(notes, pixels, width, crop_x, line_pixels, scale_x)
        recover_gray_slide_destinations!(notes, pixels, width, crop_x, line_pixels, scale_x)
        recover_gray_pull_off_frets!(notes, texts + (technique_read ? technique_read.value : []))
        notes = remove_gray_grace_artifacts(notes)
      end
      events = []
      notes.sort_by { |note| note[:x] }.each do |note|
        event = events.find do |candidate|
          !candidate[:notes].any? { |candidate_note| candidate_note[:grace] } && (candidate[:x] - note[:x]).abs < 3
        end unless note[:grace]
        if event
          event[:notes] << note
        else
          events << { x: note[:x], notes: [ note ], beam_count: nil }
        end
      end
      events
    end

    # Each event's beam count, read from the stem that hangs below the bottom
    # staff line (see raster_beam_count). Nil where no stem is found.
    def raster_beam_counts!(events, pixels, width, height, pixel_bottom, scale_x)
      events.each do |event|
        event[:beam_count] = raster_beam_count(pixels, width, height, (event[:x] / scale_x).round, pixel_bottom)
      end
    end

    # The beams that cross a stem's tail give the note value: none is a
    # quarter, one an eighth, two a sixteenth (the vector route's reading).
    def raster_beam_count(pixels, width, height, x_px, pixel_bottom)
      stem = raster_stem(pixels, width, height, x_px, pixel_bottom)
      return unless stem

      column, top, tail = stem
      # The staff line's anti-aliased edge spans the stem's width and is no beam.
      beam_rows = ([ top, pixel_bottom + RASTER_STAFF_EDGE_PX ].max..tail).select do |y|
        raster_run_length(pixels, width, column, y, -1) + raster_run_length(pixels, width, column, y, 1) >= RASTER_BEAM_EXTENT_PX
      end
      # A beam's rows can fade within its thickness; rows this close are one beam.
      levels = beam_rows.chunk_while { |a, b| b - a <= RASTER_BEAM_GAP_PX + 1 }.count
      # A half note's stem is a short stub that starts well below the staff; a
      # quarter's runs up through the staff, so a stub with no beam is a half.
      return -1 if levels.zero? && top - pixel_bottom >= RASTER_HALF_STUB_PX
      [ levels, 2 ].min
    end

    # The stem nearest a note's expected stem column: a dark run that starts
    # below the bottom staff line (a stem can start a few rows under its
    # fret digit) and is at least RASTER_STEM_MIN_PX long.
    def raster_stem(pixels, width, height, x_px, pixel_bottom)
      stems = ((x_px - 2)..(x_px + 30)).filter_map do |column|
        next unless column.between?(0, width - 1)

        top = ((pixel_bottom + 1)..(pixel_bottom + RASTER_STEM_START_PX)).find do |y|
          raster_dark?(pixels, width, column, y) && raster_column_run(pixels, width, column, y, height) >= RASTER_STEM_MIN_PX
        end
        next unless top

        [ column, top, top + raster_column_run(pixels, width, column, top, height) - 1 ]
      end
      stems.min_by { |column, _top, _tail| (column - (x_px + 6)).abs }
    end

    # The dark rows running down from y in one column.
    def raster_column_run(pixels, width, column, y, height)
      length = 0
      length += 1 while y + length < height && raster_dark?(pixels, width, column, y + length)
      length
    end

    def raster_dark?(pixels, width, x, y)
      pixels.getbyte(y * width + x) < DARK_PIXEL
    end

    def raster_run_length(pixels, width, x, y, step)
      length = 0
      x += step
      while x.between?(0, width - 1) && length < RASTER_RUN_LIMIT_PX && raster_dark?(pixels, width, x, y)
        length += 1
        x += step
      end
      length
    end

    def gray_grace_items(components, values, glyph_groups, glyph_values, crop_x, crop_y, line_pixels, scale_x, scale_y, page,
                         ocr_threshold: OCR_PIXEL)
      return [] unless ocr_threshold == GRAY_OCR_PIXEL

      items = components.each_with_index.filter_map do |component, index|
        next unless component[:height].between?(14, 21) && component[:width].between?(7, 11)
        next unless values[index].nil? || %w[3 4].include?(values[index])

        center = crop_y + component[:y] + component[:height] / 2.0
        row = line_pixels.each_index.min_by { |candidate| (line_pixels[candidate] - center).abs }
        next unless (line_pixels[row] - center).abs <= 8

        destination, destination_index = components.each_with_index.filter_map do |candidate, candidate_index|
          next if candidate_index == index || candidate[:x] <= component[:x]
          next unless candidate[:x] - component[:x] <= 60
          candidate_center = crop_y + candidate[:y] + candidate[:height] / 2.0
          candidate_row = line_pixels.each_index.min_by { |candidate_row| (line_pixels[candidate_row] - candidate_center).abs }
          next unless candidate_row == row
          candidate_group = glyph_group_for_component(glyph_groups, candidate, candidate_row)
          candidate_group_index = candidate_group && glyph_groups.index(candidate_group)
          candidate_glyph_value = candidate_group_index && glyph_values[candidate_group_index]
          destination_value = candidate_glyph_value || raster_component_value(values[candidate_index], candidate, crop_y, line_pixels)
          next unless %w[2 4].include?(destination_value)

          [ candidate, candidate_index ]
        end.min_by { |candidate, _candidate_index| candidate[:x] }
        next unless destination

        x = (crop_x + component[:x]) * scale_x
        y = page.height - center * scale_y
        destination_group = glyph_group_for_component(glyph_groups, destination, row)
        destination_group_index = destination_group && glyph_groups.index(destination_group)
        destination_glyph_value = destination_group_index && glyph_values[destination_group_index]
        destination_fret = destination_glyph_value || raster_component_value(values[destination_index], destination, crop_y, line_pixels)
        { x: x, y: y, text: destination_fret == "2" ? "4" : "3",
          end_x: (crop_x + component[:x] + component[:width]) * scale_x, source: :component, fallback_zero: false,
          grace: true, grace_technique: destination_fret == "2" ? "pull-off" : "slide-in", component: component }
      end
      items + gray_grace_chord_items(
        components, values, glyph_groups, glyph_values, crop_x, crop_y, line_pixels, scale_x, scale_y, page
      )
    end

    # A compact slide into a chord prints the destination frets as two small
    # digits at the same x coordinate. They are not a normal grace event and
    # therefore need to be recovered as a pair, one string at a time.
    def gray_grace_chord_items(components, values, glyph_groups, glyph_values, crop_x, crop_y, line_pixels, scale_x, scale_y,
                               page)
      destination_groups = cluster_components_by_x(components.filter do |component|
        component[:width].between?(7, 12) && component[:height].between?(9, 21)
      end)
      destination_groups.filter_map do |destination_components|
        next unless destination_components.length >= 2

        rows = destination_components.map do |component|
          center = crop_y + component[:y] + component[:height] / 2.0
          line_pixels.each_index.min_by { |row| (line_pixels[row] - center).abs }
        end.uniq
        next unless rows.length >= 2

        next unless destination_components.all? do |component|
          row = line_pixels.each_index.min_by do |candidate|
            (line_pixels[candidate] - (crop_y + component[:y] + component[:height] / 2.0)).abs
          end
          source = components.find do |candidate|
            next false unless candidate[:x] < component[:x]
            next false unless component[:x] - candidate[:x] <= 80
            next false unless candidate[:width].between?(8, 18) && candidate[:height].between?(18, 30)

            center = crop_y + candidate[:y] + candidate[:height] / 2.0
            source_row = line_pixels.each_index.min_by { |candidate_row| (line_pixels[candidate_row] - center).abs }
            source_row == row
          end
          source && raster_slide_stroke?(
            @gray_raster_pixels, @gray_raster_width, crop_x + source[:x], crop_x + component[:x], line_pixels[row]
          )
        end

        destination_components.filter_map do |component|
          index = components.index(component)
          value = gray_component_digit_value(component, index, values, glyph_groups, glyph_values, crop_y, line_pixels)
          next unless %w[2 3 4].include?(value)

          center = crop_y + component[:y] + component[:height] / 2.0
          row = line_pixels.each_index.min_by { |candidate| (line_pixels[candidate] - center).abs }
          {
            x: (crop_x + component[:x]) * scale_x,
            y: page.height - center * scale_y,
            text: value,
            end_x: (crop_x + component[:x] + component[:width]) * scale_x,
            source: :component,
            fallback_zero: false,
            grace: true,
            grace_technique: "slide-in",
            component: component,
            string: row
          }
        end
      end.flatten
    end

    def cluster_components_by_x(components)
      components.sort_by { |component| component[:x] }.each_with_object([]) do |component, groups|
        if groups.last && component[:x] - groups.last.map { |item| item[:x] }.max <= 5
          groups.last << component
        else
          groups << [ component ]
        end
      end
    end

    def gray_component_digit_value(component, index, values, glyph_groups, glyph_values, crop_y, line_pixels)
      row = line_pixels.each_index.min_by do |candidate|
        (line_pixels[candidate] - (crop_y + component[:y] + component[:height] / 2.0)).abs
      end
      group = glyph_group_for_component(glyph_groups, component, row)
      group_index = group && glyph_groups.index(group)
      value = group_index && glyph_values[group_index]
      value ||= raster_component_value(values[index], component, crop_y, line_pixels)
      value ||= gray_digit_shape_hint(component, @gray_raster_binary, @gray_raster_binary_width)
      value
    end

    def remove_gray_grace_artifacts(notes)
      grace_notes = notes.select { |note| note[:grace] }
      notes.reject do |note|
        next false if note[:grace]
        next false unless note[:fallback_zero]

        grace_notes.any? do |grace|
          (grace[:x] - note[:x]).abs <= 3 && note[:string] > grace[:string]
        end
      end
    end

    def recover_gray_slide_destinations!(notes, pixels, width, crop_x, line_pixels, scale_x)
      notes.each do |note|
        component = note[:component]
        next unless component && note[:fallback_zero] && note[:fret].zero?

        previous = notes.select do |candidate|
          candidate[:string] == note[:string] && candidate[:x] < note[:x] && candidate[:fret].positive?
        end.max_by { |candidate| candidate[:x] }
        next unless previous
        next if previous[:raster_slide]

        source_x = (previous[:x] / scale_x).round
        target_x = crop_x + component[:x]
        next unless target_x - source_x <= 80
        next unless raster_slide_stroke?(pixels, width, source_x, target_x, line_pixels[note[:string]])

        note[:fret] = 4
        note[:fallback_zero] = false
        previous[:raster_slide] = true
      end
    end

    # A slide stroke can touch the source digit and prevent both component OCR
    # and glyph OCR from identifying it. In that case the digit is commonly
    # retained as a zero fallback even though the scan clearly shows a fretted
    # source. Recover the source before the normal destination recovery runs so
    # slides to open strings remain 2-to-0 rather than 0-to-0.
    def recover_gray_slide_origins!(notes, pixels, width, crop_x, line_pixels, scale_x)
      notes.group_by { |note| note[:string] }.each_value do |string_notes|
        string_notes.sort_by { |note| note[:x] }.each_cons(2) do |source, target|
          next if source[:grace]
          zero_origin = source[:fallback_zero] && source[:fret].zero?
          # A 2 that OCR reads (not a fallback) is an origin when its slide stroke is drawn.
          read_origin = !zero_origin && source[:fret] == 2 && !source[:fallback_zero]
          next unless zero_origin || read_origin
          next unless target[:x] - source[:x] <= 24
          next unless target[:fret].positive? || target[:fallback_zero]

          source_x = (source[:x] / scale_x).round
          target_x = (target[:x] / scale_x).round
          next unless raster_slide_stroke?(pixels, width, source_x, target_x, line_pixels[source[:string]])

          source[:fret] = 2 if zero_origin
          source[:fallback_zero] = false
          source[:raster_slide] = true
        end
      end
    end

    def recover_gray_pull_off_frets!(notes, texts)
      notes.each do |note|
        next unless [ 3, 4 ].include?(note[:fret])

        following = notes.select do |candidate|
          candidate[:string] == note[:string] && candidate[:x] > note[:x] && candidate[:fret] < note[:fret]
        end.min_by { |candidate| candidate[:x] }
        next unless following && following[:fret] == 2 && following[:x] - note[:x] <= 24
        next if note[:fret] == 4 && !texts.any? do |item|
          item[:text].to_s.strip.casecmp("p").zero? && item[:x].between?(note[:x] - 8, following[:x] + 8)
        end

        note[:fret] = 3 if note[:fret] == 4
        note[:raster_pull_off] = true
      end
    end

    def raster_slide_stroke?(pixels, width, source_x, target_x, line_y, threshold: GRAY_OCR_PIXEL)
      left = source_x + 10
      right = target_x - 7
      return false if right - left < 10

      points = []
      (left..right).each do |x|
        (line_y - 22..line_y + 12).each do |y|
          next if (y - line_y).abs <= 2
          next unless pixels.getbyte(y * width + x) < threshold

          points << [ x, y ]
        end
      end
      buckets = points.group_by(&:first)
      active = buckets.select { |_x, values| values.length <= 6 }
      return false unless active.length >= 8

      ys = active.values.flat_map { |values| values.map(&:last) }
      ys.max - ys.min >= 8
    end

    def deduplicate_raster_notes(notes)
      notes.each_with_object([]) do |note, result|
        duplicate = result.find do |candidate|
          !candidate[:grace] && !note[:grace] && candidate[:string] == note[:string] && (candidate[:x] - note[:x]).abs < 5
        end
        if duplicate
          index = result.index(duplicate)
          result[index] = note if duplicate[:fallback_zero] && note[:source] == :glyph && note[:fret].between?(2, 8)
          next
        end

        result << note
      end
    end

    def merge_staff_fragments(components)
      result = components.map(&:dup)
      loop do
        first, second = result.combination(2).find do |left, right|
          horizontal_overlap = [ left[:x] + left[:width], right[:x] + right[:width] ].min - [ left[:x], right[:x] ].max
          horizontal_gap = [ left[:x], right[:x] ].max - [ left[:x] + left[:width], right[:x] + right[:width] ].min
          vertical_gap = [ left[:y], right[:y] ].max - [ left[:y] + left[:height], right[:y] + right[:height] ].min
          merged_width = [ left[:x] + left[:width], right[:x] + right[:width] ].max - [ left[:x], right[:x] ].min
          merged_height = [ left[:y] + left[:height], right[:y] + right[:height] ].max - [ left[:y], right[:y] ].min

          (horizontal_overlap >= 2 || horizontal_gap <= 3) && vertical_gap.between?(0, 6) &&
            merged_width <= MAX_COMPONENT_WIDTH && merged_height <= MAX_COMPONENT_HEIGHT
        end
        break unless first

        result.delete(first)
        result.delete(second)
        result << {
          x: [ first[:x], second[:x] ].min,
          y: [ first[:y], second[:y] ].min,
          width: [ first[:x] + first[:width], second[:x] + second[:width] ].max - [ first[:x], second[:x] ].min,
          height: [ first[:y] + first[:height], second[:y] + second[:height] ].max - [ first[:y], second[:y] ].min,
          area: first[:area] + second[:area]
        }
      end
      result
    end

    # A fret digit worth checking: not read by Tesseract with confidence
    # (a zero or digit inferred from its shape instead, or a low score).
    def uncertain_digit?(item)
      return false unless item[:source] == :component

      read = item[:read_as]
      # A zero found by its ring shape where Tesseract read nothing is
      # reliable; one that overrides a digit Tesseract did read is not.
      return !read.nil? && read != item[:text] if item[:fallback_zero] || read.nil?

      confidence = item[:component]&.dig(:ocr_confidence)
      read != item[:text] || confidence.nil? || confidence < CONFIDENT_OCR
    end

    def raster_component_value(value, component, crop_y, line_pixels)
      return value unless value.nil? || value == "8"
      return value unless zero_candidate?(component, crop_y, line_pixels)

      "0"
    end

    def recover_gray_digit_values!(values, components, binary, width, glyph_groups, glyph_values, crop_y, line_pixels)
      components.each_with_index do |component, index|
        hint = gray_digit_shape_hint(component, binary, width)
        next unless hint
        next unless values[index].nil?
        center = crop_y + component[:y] + component[:height] / 2.0
        row = line_pixels.each_index.min_by { |candidate| (line_pixels[candidate] - center).abs }
        group = glyph_group_for_component(glyph_groups, component, row)
        group_index = group && glyph_groups.index(group)
        next if group_index && glyph_values[group_index].to_s.match?(/\A[1-9]\z/)

        values[index] = hint
      end
    end

    def gray_digit_shape_hint(component, binary, width)
      height = component[:height]
      component_width = component[:width]
      return unless height.between?(9, 30) && component_width.between?(7, 18)
      return unless binary && width

      rows = (component[:y]...(component[:y] + height)).map do |row|
        (component[:x]...(component[:x] + component_width)).count do |column|
          binary.getbyte(row * width + column) < GRAY_OCR_PIXEL
        end
      end
      columns = (component[:x]...(component[:x] + component_width)).map do |column|
        (component[:y]...(component[:y] + height)).count do |row|
          binary.getbyte(row * width + column) < GRAY_OCR_PIXEL
        end
      end
      right_edge = columns.last([ 3, component_width ].min).sum.fdiv(height)
      middle = columns[[ component_width / 2 - 1, 0 ].max, [ 3, component_width ].min].sum.fdiv(height)
      center = rows[[ height / 2 - 1, 0 ].max, [ 3, height ].min].sum.fdiv(component_width)
      top = rows.first([ 3, height ].min).sum.fdiv(component_width)
      bottom = rows.last([ 3, height ].min).sum.fdiv(component_width)

      return "3" if height < 16 && top >= 2.0 && bottom <= 1.5 && center <= 1.9 && right_edge >= 1.5
      return "2" if height < 20 && top >= 1.8 && bottom >= 1.5 && center <= 1.7 && right_edge <= 1.5
      return "3" if top >= 2.0 && (top - bottom) >= 0.9 && bottom <= 1.5 && middle <= 2.2 && center <= 1.9
      return "4" if right_edge >= 2.5 && center >= 2.5 && top <= 1.8 && bottom <= 1.5

      nil
    end

    # A 0 misread as 6, 8 or 9: one hole, tall and vertically centred (a 9's
    # hole sits high, a 6's low, and an 8 has two). Where a staff line
    # crosses the glyph, only strokes running straight through it count.
    def ring_zero_shape?(component, binary, width, line_rows = [], min_hole_px: 1)
      grid = component[:height].times.map do |row|
        component[:width].times.map { |column| binary.getbyte((component[:y] + row) * width + component[:x] + column).zero? }
      end
      line_rows.each do |line|
        center = line - component[:y]
        above = center - 3
        below = center + 3
        next unless above >= 0 && below < grid.length

        (above + 1...below).each do |row|
          grid[row] = grid[row].each_index.map { |column| grid[above][column] && grid[below][column] }
        end
      end
      # A stray light pixel inside a stroke is a hole too small to be the zero's.
      holes = enclosed_regions(grid).select { |hole| hole.length >= min_hole_px }
      return false unless holes.length == 1

      rows = holes.first.map(&:first)
      height = component[:height].to_f
      center = (rows.min + rows.max) / 2.0
      rows.max - rows.min + 1 >= height * 0.45 && (center - (height - 1) / 2.0).abs <= height * 0.15
    end

    # The H or P of a technique label: an H is two strokes, open at top and
    # bottom with no hole; a P has its hole high and only its stem below.
    def technique_letter_shape?(component, binary, width, line_rows)
      grid = component[:height].times.map do |row|
        component[:width].times.map { |column| binary.getbyte((component[:y] + row) * width + component[:x] + column).zero? }
      end
      runs = ->(row) { row.chunk_while { |a, b| a == b }.count { |chunk| chunk.first } }
      holes = enclosed_regions(grid)
      height = grid.length
      return true if holes.empty? && runs.call(grid.first) == 2 && runs.call(grid.last) == 2
      return false unless holes.length == 1

      center = holes.first.sum(&:first).fdiv(holes.first.length)
      foot = grid.last([ (height * 0.3).round, 1 ].max)
      center < height * 0.4 && foot.all? { |row| row.rindex(true).nil? || row.rindex(true) < grid.first.length * 0.45 }
    end

    # A glyph OCR left unread is taken as a 0 only when it has a zero's ring:
    # a hole enclosed by its ink. Small marks (slurs, stems, scraps) have none;
    # the ink area alone does not separate a small zero from them.
    def unread_small_zero?(component, raw_value, binary, width, line_rows)
      return false unless raw_value.nil? && component[:area] < UNREAD_ZERO_MIN_AREA

      # Ink of a full zero, or a small glyph whose ring is a zero's: a ring of
      # at least UNREAD_RING_MIN_AREA, centred on a string line, as a fret is.
      center = component[:y] + component[:height] / 2.0
      on_line = line_rows.any? { |line| (center - line).abs <= UNREAD_ZERO_LINE_PX }
      !(component[:area] >= UNREAD_RING_MIN_AREA && on_line &&
        ring_zero_shape?(component, binary, width, line_rows, min_hole_px: UNREAD_ZERO_HOLE_PX))
    end

    # The 1 of a fret that OCR leaves unread: narrow, with no hole in its ink.
    def unread_one_shape?(component, binary, width)
      return false unless component[:width].between?(8, 14)

      grid = component[:height].times.map do |row|
        component[:width].times.map { |column| binary.getbyte((component[:y] + row) * width + component[:x] + column).zero? }
      end
      # A 2 has no hole either, but its base is a stroke across the glyph.
      base = grid.last(3).map { |row| row.count(true).fdiv(row.length) }.max
      enclosed_regions(grid).empty? && base < UNREAD_ONE_BASE_RATIO
    end

    def zero_candidate?(component, crop_y, line_pixels)
      return false unless component[:width].between?(10, 24)
      return false unless component[:height].between?(18, 30)
      return false unless component[:area] >= 80

      center = crop_y + component[:y] + component[:height] / 2.0
      line_pixels.any? { |line| (center - line).abs <= 14 }
    end

    def gray_zero_shape?(component, binary, width)
      height = component[:height]
      component_width = component[:width]
      return false unless binary && width && height.between?(18, 30) && component_width.between?(10, 18)

      rows = (component[:y]...(component[:y] + height)).map do |row|
        (component[:x]...(component[:x] + component_width)).count do |column|
          binary.getbyte(row * width + column) < GRAY_OCR_PIXEL
        end
      end
      columns = (component[:x]...(component[:x] + component_width)).map do |column|
        (component[:y]...(component[:y] + height)).count do |row|
          binary.getbyte(row * width + column) < GRAY_OCR_PIXEL
        end
      end
      center = rows[[ height / 2 - 1, 0 ].max, [ 3, height ].min].sum.fdiv(component_width)
      top = rows.first([ 3, height ].min).sum.fdiv(component_width)
      right_edge = columns.last([ 3, component_width ].min).sum.fdiv(height)
      center >= 2.0 && top <= 1.2 && right_edge <= 1.7
    end

    # How far from the staff's left end a time signature can reach, scaled
    # from 70 pixels at 24-pixel staff spacing.
    def signature_margin(line_pixels)
      (70 * [ (line_pixels.last - line_pixels.first) / 4.0 / 24, 1.0 ].max).round
    end

    def signature_zone?(components, crop_x, crop_y, line_pixels)
      candidates = components.select do |component|
        next false unless component[:x] <= signature_margin(line_pixels)
        next false unless component[:height] >= 10

        center = crop_y + component[:y] + component[:height] / 2.0
        line_pixels.any? { |line| (center - line).abs <= 18 }
      end
      rows = candidates.map do |component|
        center = crop_y + component[:y] + component[:height] / 2.0
        line_pixels.each_index.min_by { |index| (line_pixels[index] - center).abs }
      end.uniq
      rows.length >= 2
    end

    def raster_glyph_notes(components, pixels, width, crop_x, crop_y, line_pixels, page, scale_x, scale_y, directory,
                           existing_notes:, ocr_threshold: OCR_PIXEL, groups: nil, values: nil)
      groups ||= raster_glyph_groups(components, crop_y, line_pixels, gray_scan: ocr_threshold == GRAY_OCR_PIXEL)
      values ||= ocr_glyph_groups(
        groups, pixels, width, crop_x, line_pixels, directory, threshold: ocr_threshold
      )
      signature_zone = signature_zone?(components, crop_x, crop_y, line_pixels)

      groups.each_with_index.filter_map do |group, index|
        value = values[index]
        next unless value&.match?(/\A\d\z/)
        # A single digit is already within the supported 0..24 fret range.
        next if signature_zone && group[:x0] <= signature_margin(line_pixels)

        x = (crop_x + group[:x0]) * scale_x
        string = group[:row]
        existing = existing_notes.find { |note| note[:string] == string && (note[:x] - x).abs < 5 }
        next if existing && !(existing[:fallback_zero] && value.to_i.between?(1, 8))

        {
          x: x,
          y: page.height - line_pixels[string] * scale_y,
          string: string,
          fret: value.to_i,
          dead: false,
          ghost: false,
          dotted: false,
          source: :glyph,
          fallback_zero: false
        }
      end
    end

    def glyph_group_for_component(groups, component, row)
      groups.find do |group|
        group[:row] == row && component[:x] >= group[:x0] && component[:x] < group[:x1]
      end
    end

    def raster_glyph_groups(components, crop_y, line_pixels, gray_scan: false)
      by_row = line_pixels.each_index.to_h { |row| [ row, [] ] }
      components.each do |component|
        center = crop_y + component[:y] + component[:height] / 2.0
        row = line_pixels.each_index.min_by { |index| (line_pixels[index] - center).abs }
        next unless (line_pixels[row] - center).abs <= 18
        next if gray_scan && raster_stem_fragment?(component, components, crop_y, line_pixels, row)

        by_row[row] << component
      end
      by_row.flat_map do |row, row_components|
        row_components.sort_by { |component| component[:x] }.each_with_object([]) do |component, groups|
          previous = groups.last
          if previous && component[:x] - previous[:x1] <= 12 &&
             (!gray_scan || (previous[:max_height] >= 12 && component[:height] >= 12))
            previous[:x1] = [ previous[:x1], component[:x] + component[:width] ].max
            previous[:max_height] = [ previous[:max_height], component[:height] ].max
          else
            groups << {
              row: row, x0: component[:x], x1: component[:x] + component[:width], max_height: component[:height]
            }
          end
        end
      end
    end

    def raster_stem_fragment?(component, components, crop_y, line_pixels, row)
      return false unless component[:width] <= 7 && component[:height] >= 14

      components.any? do |other|
        next false if other.equal?(component)

        other_center = crop_y + other[:y] + other[:height] / 2.0
        other_row = line_pixels.each_index.min_by { |index| (line_pixels[index] - other_center).abs }
        next false unless other_row == row - 1

        [ component[:x] + component[:width], other[:x] + other[:width] ].min - [ component[:x], other[:x] ].max >= 2
      end
    end

    def ocr_glyph_groups(groups, pixels, width, crop_x, line_pixels, directory, threshold: OCR_PIXEL)
      return [] if groups.empty?

      tile_width = 160
      tile_height = 80
      columns = 8
      rows = (groups.length.to_f / columns).ceil
      atlas_width = columns * tile_width
      atlas_height = rows * tile_height
      atlas = "\xff".b * (atlas_width * atlas_height)
      groups.each_with_index do |group, index|
        glyph_x0 = [ crop_x + group[:x0] - 5, 0 ].max
        glyph_x1 = crop_x + group[:x1] + 5
        glyph_y0 = [ line_pixels[group[:row]] - 16, 0 ].max
        glyph_y1 = line_pixels[group[:row]] + 12
        glyph_width = glyph_x1 - glyph_x0 + 1
        glyph_height = glyph_y1 - glyph_y0 + 1
        tile_x = (index % columns) * tile_width
        tile_y = (index / columns) * tile_height
        offset_x = tile_x + (tile_width - glyph_width) / 2
        offset_y = tile_y + (tile_height - glyph_height) / 2

        glyph_height.times do |row|
          glyph_width.times do |column|
            value = pixels.getbyte((glyph_y0 + row) * width + glyph_x0 + column)
            atlas.setbyte((offset_y + row) * atlas_width + offset_x + column, value < threshold ? 0 : 255)
          end
        end
      end

      image_path = File.join(directory, "glyph-groups-#{groups.object_id}.png")
      Vips::Image.new_from_memory(atlas, atlas_width, atlas_height, 1, :uchar)
        .resize(2.0, kernel: :nearest)
        .write_to_file(image_path)
      output, _error, status = PdfCommand.capture3(
        "tesseract", image_path, "stdout", "--psm", "6", "tsv", "-c", "tessedit_char_whitelist=0123456789"
      )
      return Array.new(groups.length) unless status.success?

      values = Array.new(groups.length)
      output.lines.drop(1).each do |line|
        fields = line.chomp.split("\t", -1)
        next unless fields.length >= 12 && fields[10].to_f >= MIN_OCR_CONFIDENCE
        text = fields[11].to_s.strip[/\d/]
        next unless text

        x, y, box_width, box_height = fields.values_at(6, 7, 8, 9).map(&:to_f)
        tile_column = ((x + box_width / 2) / 2 / tile_width).floor
        tile_row = ((y + box_height / 2) / 2 / tile_height).floor
        index = tile_row * columns + tile_column
        values[index] = text if index.between?(0, groups.length - 1)
      end
      values
    end

    def raster_technique_texts(pixels, width, height, x0, x1, pixel_top, page, scale_x, scale_y, directory,
                               ocr_threshold: OCR_PIXEL)
      crop_x = x0
      crop_y = [ pixel_top - 65, 0 ].max
      crop_width = x1 - x0 + 1
      crop_height = [ pixel_top + 5, 0 ].max - crop_y + 1
      return [] if crop_width <= 0 || crop_height <= 0

      image_path = File.join(directory, "techniques-#{x0}-#{pixel_top}.png")
      Vips::Image.new_from_memory(pixels, width, height, 1, :uchar)
        .crop(crop_x, crop_y, crop_width, crop_height)
        .write_to_file(image_path)
      output, _error, status = PdfCommand.capture3(
        "tesseract", image_path, "stdout", "--psm", "6", "tsv", "-c", "tessedit_char_whitelist=hHpPsS"
      )
      return [] unless status.success?

      detected = output.lines.drop(1).filter_map do |line|
        fields = line.chomp.split("\t", -1)
        next unless fields.length >= 12 && fields[10].to_f >= MIN_OCR_CONFIDENCE
        label = fields[11].to_s.strip
        next unless label.match?(/\A[hHpPsS]+\z/)

        x, y, box_width, box_height = fields.values_at(6, 7, 8, 9).map(&:to_f)
        {
          x: (crop_x + x + box_width / 2.0) * scale_x,
          y: page.height - (crop_y + y + box_height) * scale_y,
          text: label
        }
      end
      detected + enhanced_raster_technique_texts(
        pixels, width, crop_x, crop_y, crop_width, crop_height, page, scale_x, scale_y, directory,
        ocr_threshold: ocr_threshold
      )
    rescue Vips::Error
      []
    end

    def enhanced_raster_technique_texts(pixels, width, crop_x, crop_y, crop_width, crop_height, page, scale_x, scale_y,
                                        directory, ocr_threshold: OCR_PIXEL)
      return [] unless ocr_threshold == GRAY_OCR_PIXEL

      [ 140, 160, 220 ].flat_map do |threshold|
        binary = "\xff".b * (crop_width * crop_height)
        crop_height.times do |row|
          crop_width.times do |column|
            value = pixels.getbyte((crop_y + row) * width + crop_x + column)
            binary.setbyte(row * crop_width + column, 0) if value < threshold
          end
        end
        image_path = File.join(directory, "techniques-gray-#{threshold}-#{crop_x}-#{crop_y}.png")
        Vips::Image.new_from_memory(binary, crop_width, crop_height, 1, :uchar)
          .resize(2.0, kernel: :nearest)
          .write_to_file(image_path)
        output, _error, status = PdfCommand.capture3(
          "tesseract", image_path, "stdout", "--psm", "6", "tsv", "-c", "tessedit_char_whitelist=hHpPsS"
        )
        next [] unless status.success?

        output.lines.drop(1).filter_map do |line|
          fields = line.chomp.split("\t", -1)
          next unless fields.length >= 12
          label = fields[11].to_s.strip
          next unless label.match?(/\A[hHpPsS]\z/)

          x, y, box_width, box_height = fields.values_at(6, 7, 8, 9).map(&:to_f)
          {
            x: (crop_x + (x + box_width / 2.0) / 2.0) * scale_x,
            y: page.height - (crop_y + (y + box_height) / 2.0) * scale_y,
            text: label
          }
        end
      end.uniq { |item| [ item[:x].round(1), item[:text].downcase ] }
    rescue Vips::Error
      []
    end

    def raster_fingering_texts(pixels, width, height, x0, pixel_bottom, page, scale_x, scale_y)
      crop_y = pixel_bottom + 45
      crop_bottom = [ pixel_bottom + 100, height - 1 ].min
      crop_width = [ width - x0, 0 ].max
      crop_height = crop_bottom - crop_y + 1
      return [] if crop_width <= 0 || crop_height <= 0

      binary = "\xff".b * (crop_width * crop_height)
      crop_height.times do |row|
        crop_width.times do |column|
          value = pixels.getbyte((crop_y + row) * width + x0 + column)
          binary.setbyte(row * crop_width + column, 0) if value < OCR_PIXEL
        end
      end
      components = connected_components(binary, crop_width, crop_height).select do |component|
        component[:width].between?(3, 35) && component[:height].between?(14, 35) && component[:area] >= 20
      end
      merge_staff_fragments(components).filter_map do |component|
        # Filtering and fragment merging both cap the width at 35, which always maps to a letter.
        value = raster_fingering_value(component[:width])

        {
          x: (x0 + component[:x] + component[:width] / 2.0) * scale_x,
          y: page.height - (crop_y + component[:y] + component[:height] / 2.0) * scale_y,
          text: value
        }
      end
    end

    def raster_fingering_value(width)
      return "I" if width <= 10
      return "T" if width <= 21

      "M" if width <= 35
    end

    def cleaned_binary(pixels, width, crop_x, crop_y, crop_width, crop_height, line_pixels, threshold: OCR_PIXEL)
      size = crop_width * crop_height
      binary = ("\xff".b * size)
      crop_height.times do |row|
        source = (crop_y + row) * width + crop_x
        target = row * crop_width
        crop_width.times { |column| binary.setbyte(target + column, 0) if pixels.getbyte(source + column) < threshold }
      end

      # Run lengths were tuned on 24-pixel staff spacing; larger staves
      # have larger digits.
      scale = [ (line_pixels.last - line_pixels.first) / 4.0 / 24, 1.0 ].max
      stem = (24 * scale).round
      run = (18 * scale).round
      band = (3 * scale).round
      crop_width.times do |column|
        remove_vertical_runs(binary, crop_width, crop_height, column, stem)
      end
      line_pixels.each do |line_y|
        local_y = line_y - crop_y
        next unless local_y.between?(0, crop_height - 1)

        rows = (local_y - band..local_y + band).select { |row| row.between?(0, crop_height - 1) }
        original = rows.map { |row| binary.byteslice(row * crop_width, crop_width) }
        rows.each { |row| remove_runs(binary, crop_width, row, run) }
        restore_strokes_through_line(binary, crop_width, crop_height, rows, original) if scale > 1.0
      end
      crop_height.times { |row| remove_runs(binary, crop_width, row, run) }
      binary
    end

    # A digit centred on a staff line is cut in two when the line is
    # removed. Put back its columns where ink continues straight through
    # the line band from above and below.
    def restore_strokes_through_line(binary, width, height, rows, original)
      above = rows.first - 1
      below = rows.last + 1
      return if above.negative? || below >= height

      width.times do |column|
        next unless binary.getbyte(above * width + column).zero? && binary.getbyte(below * width + column).zero?

        rows.each_with_index { |row, index| binary.setbyte(row * width + column, original[index].getbyte(column)) }
      end
    end

    def remove_runs(binary, width, row, minimum)
      column = 0
      while column < width
        column += 1 while column < width && binary.getbyte(row * width + column) != 0
        start = column
        column += 1 while column < width && binary.getbyte(row * width + column) == 0
        (start...column).each { |x| binary.setbyte(row * width + x, 255) } if column - start >= minimum
      end
    end

    def remove_vertical_runs(binary, width, height, column, minimum)
      row = 0
      while row < height
        row += 1 while row < height && binary.getbyte(row * width + column) != 0
        start = row
        row += 1 while row < height && binary.getbyte(row * width + column) == 0
        (start...row).each { |y| binary.setbyte(y * width + column, 255) } if row - start >= minimum
      end
    end

    def connected_components(binary, width, height)
      seen = Array.new(width * height, false)
      components = []
      height.times do |y|
        width.times do |x|
          start = y * width + x
          next if seen[start] || binary.getbyte(start) != 0

          seen[start] = true
          stack = [ start ]
          min_x = max_x = x
          min_y = max_y = y
          area = 0
          until stack.empty?
            position = stack.pop
            current_y, current_x = position.divmod(width)
            area += 1
            min_x = current_x if current_x < min_x
            max_x = current_x if current_x > max_x
            # Row-major discovery starts at the component's topmost row.
            max_y = current_y if current_y > max_y
            [ [ current_x - 1, current_y ], [ current_x + 1, current_y ],
              [ current_x, current_y - 1 ], [ current_x, current_y + 1 ] ].each do |neighbor_x, neighbor_y|
              next unless neighbor_x.between?(0, width - 1) && neighbor_y.between?(0, height - 1)

              neighbor = neighbor_y * width + neighbor_x
              next if seen[neighbor] || binary.getbyte(neighbor) != 0

              seen[neighbor] = true
              stack << neighbor
            end
          end
          components << { x: min_x, y: min_y, width: max_x - min_x + 1, height: max_y - min_y + 1, area: area }
        end
      end
      components
    end

    # Reads each glyph as a digit: first in a grid, then glyphs the grid left
    # empty stacked one per line, keeping only confident reads. Glyphs
    # shorter than min_height (the "o" of a "Po" label) are not re-read.
    def ocr_components(components, directory, original_pixels, original_width, crop_x, crop_y, threshold: OCR_PIXEL,
                       min_height: 0)
      return [] if components.empty?

      values = grid_ocr_components(components, directory, original_pixels, original_width, crop_x, crop_y, threshold)
      unread = components.each_index.select { |index| values[index].nil? && components[index][:height] >= min_height }
      stacked = Array.new(unread.length)
      unread.map { |index| components[index] }.each_slice(OCR_BATCH).with_index do |batch, batch_index|
        read_component_batch(batch, batch_index * OCR_BATCH, stacked, directory, original_pixels, original_width,
          crop_x, crop_y, threshold)
      end
      unread.each_with_index { |index, position| values[index] = stacked[position] }
      # Tesseract can miss a glyph inside a batch; a glyph still unread is read
      # alone, so a neighbour in the batch does not decide its value.
      unread.each do |index|
        next unless values[index].nil?

        alone = Array.new(1)
        read_component_batch([ components[index] ], 0, alone, directory, original_pixels, original_width,
          crop_x, crop_y, threshold, psm: "10")
        values[index] = alone[0]
      end
      values
    end

    # Reads glyphs laid out in a grid. On small, close glyphs Tesseract reads
    # them one by one; on larger ones it may read a whole row as one word
    # with no confidence, leaving them empty.
    def grid_ocr_components(components, directory, original_pixels, original_width, crop_x, crop_y, threshold)
      return [] if components.empty?

      tile_width = 80
      tile_height = 80
      columns = 12
      rows = (components.length.to_f / columns).ceil
      atlas_width = columns * tile_width
      atlas_height = rows * tile_height
      atlas = "\xff".b * (atlas_width * atlas_height)
      components.each_with_index do |component, index|
        tile_x = (index % columns) * tile_width
        tile_y = (index / columns) * tile_height
        offset_x = tile_x + ((tile_width - component[:width]) / 2)
        offset_y = tile_y + ((tile_height - component[:height]) / 2)
        component[:height].times do |row|
          target = (offset_y + row) * atlas_width + offset_x
          component[:width].times do |column|
            value = original_pixels.getbyte(
              (crop_y + component[:y] + row) * original_width + crop_x + component[:x] + column
            )
            atlas.setbyte(target + column, value < threshold ? 0 : 255)
          end
        end
      end
      image_path = File.join(directory, "glyph-atlas.png")
      Vips::Image.new_from_memory(atlas, atlas_width, atlas_height, 1, :uchar)
        .resize(2.0, kernel: :nearest)
        .write_to_file(image_path)
      output, _error, status = PdfCommand.capture3(
        "tesseract", image_path, "stdout", "--psm", "6", "-c", "tessedit_char_whitelist=0123456789", "tsv"
      )
      return Array.new(components.length) unless status.success?

      values = Array.new(components.length)
      output.lines.drop(1).each do |line|
        fields = line.chomp.split("\t", -1)
        next unless fields.length >= 12
        next if fields[10].to_f < MIN_OCR_CONFIDENCE
        text = fields[11].to_s.strip[/\d/]
        next unless text

        x, y, box_width, box_height = fields.values_at(6, 7, 8, 9).map(&:to_f)
        tile_column = ((x + box_width / 2) / 2 / tile_width).floor
        tile_row = ((y + box_height / 2) / 2 / tile_height).floor
        index = tile_row * columns + tile_column
        next unless index.between?(0, components.length - 1)

        values[index] = text
        components[index][:ocr_confidence] = fields[10].to_f
      end
      values
    end

    def read_component_batch(batch, first_index, values, directory, original_pixels, original_width, crop_x, crop_y,
                             threshold, psm: "6")
      tile_width = 80
      tile_height = 80
      atlas_width = tile_width
      atlas_height = batch.length * tile_height
      atlas = "\xff".b * (atlas_width * atlas_height)
      batch.each_with_index do |component, index|
        offset_x = [ (tile_width - component[:width]) / 2, 0 ].max
        offset_y = index * tile_height + [ (tile_height - component[:height]) / 2, 0 ].max
        [ component[:height], tile_height ].min.times do |row|
          target = (offset_y + row) * atlas_width + offset_x
          [ component[:width], tile_width ].min.times do |column|
            value = original_pixels.getbyte(
              (crop_y + component[:y] + row) * original_width + crop_x + component[:x] + column
            )
            atlas.setbyte(target + column, value < threshold ? 0 : 255)
          end
        end
      end
      image_path = File.join(directory, "glyph-atlas.png")
      Vips::Image.new_from_memory(atlas, atlas_width, atlas_height, 1, :uchar)
        .resize(2.0, kernel: :nearest)
        .write_to_file(image_path)
      output, _error, status = PdfCommand.capture3(
        "tesseract", image_path, "stdout", "--psm", psm, "tsv"
      )
      return unless status.success?

      output.lines.drop(1).each do |line|
        fields = line.chomp.split("\t", -1)
        next unless fields.length >= 12
        # Unsure reads are left empty so the zero and glyph-group fallbacks
        # decide, as they did before glyphs were read one per line.
        next if fields[10].to_f < CONFIDENT_OCR
        # No digit whitelist here: forced to a digit, the H and P of
        # technique labels read as a confident 0.
        text = fields[11].to_s.strip
        next unless text.match?(/\A\d\z/)

        y = fields[7].to_f
        box_height = fields[9].to_f
        index = ((y + box_height / 2) / 2 / tile_height).floor
        next unless index.between?(0, batch.length - 1)

        values[first_index + index] = text
        batch[index][:ocr_confidence] = fields[10].to_f
      end
    end

    def page_texts(image_path, page, scale_x, scale_y)
      output, _error, status = PdfCommand.capture3("tesseract", image_path, "stdout", "--psm", "11", "tsv")
      return [] unless status.success?

      words = output.lines.drop(1).filter_map do |line|
        fields = line.chomp.split("\t", -1)
        next unless fields.length >= 12
        text = fields[11].to_s.strip
        next if text.empty? || fields[10].to_f < 25

        x, y, width, height = fields.values_at(6, 7, 8, 9).map(&:to_f)
        {
          x: x * scale_x,
          y: page.height - (y + height) * scale_y,
          text: text,
          width: width * scale_x,
          confidence: fields[10].to_f,
          word: true,
          ocr_line: fields.values_at(2, 3, 4, 5)
        }
      end
      line_texts = words.group_by { |word| word[:ocr_line] }.values.filter_map do |line|
        # group_by only returns groups containing at least one word.
        ordered = line.sort_by { |word| word[:x] }
        {
          x: ordered.first[:x],
          y: ordered.map { |word| word[:y] }.max,
          text: ordered.map { |word| word[:text] }.join(" "),
          confidence: ordered.map { |word| word[:confidence] }.min
        }
      end
      visual_lines = words.sort_by { |word| [ -word[:y], word[:x] ] }.each_with_object([]) do |word, lines|
        line = lines.last
        if line && (line[:y] - word[:y]).abs <= 4
          line[:text] = "#{line[:text]} #{word[:text]}"
          line[:x] = [ line[:x], word[:x] ].min
          line[:confidence] = [ line[:confidence], word[:confidence] ].min
        else
          lines << word.except(:ocr_line, :width, :word).merge(visual: true)
        end
      end
      visual_lines + line_texts + words.map { |word| word.except(:ocr_line) }
    end

    def detect_time_signature(systems)
      system = systems.first
      return unless system

      candidates = system[:texts].to_a.filter_map do |item|
        next unless item[:text].match?(/\A[23468]\z/)
        next unless item[:x].between?(system[:bars].first - 4, system[:bars].first + 30)
        item
      end
      return unless candidates.any?

      numerator = candidates.find { |item| item[:text] == "2" }
      denominator = candidates.find { |item| item[:text] == "4" && numerator && item[:y] < numerator[:y] }
      return { numerator: 2, denominator: 4 } if numerator && denominator

      nil
    end

    def detect_raster_time_signature(pixels, width, system, directory)
      return unless system

      line_pixels = system[:pixel_line_pixels].to_a
      return unless line_pixels.length == 5

      # The search box was measured on a scan with 24-pixel staff spacing;
      # scale it for larger or smaller staves.
      scale = (line_pixels.last - line_pixels.first) / 4.0 / 24
      x0 = system[:pixel_x0].to_i + (10 * scale).round
      x1 = system[:pixel_x0].to_i + (75 * scale).round
      numerator = raster_signature_digit(
        pixels, width, x0, line_pixels.first - (18 * scale).round, x1, line_pixels[2] + (2 * scale).round,
        directory, "numerator"
      )
      denominator = raster_signature_digit(
        pixels, width, x0, line_pixels[2] - (9 * scale).round, x1, line_pixels.last + (16 * scale).round,
        directory, "denominator"
      )
      numerator, denominator = stacked_signature_digits(pixels, width, x0, x1, line_pixels, scale, directory) unless
        numerator && denominator && numerator.between?(2, 8) && [ 4, 8 ].include?(denominator)
      return unless numerator && denominator
      return unless numerator.between?(2, 8) && [ 4, 8 ].include?(denominator)

      { numerator: numerator, denominator: denominator }
    end

    # Reads a time signature as two stacked bands of ink once the staff
    # lines are cleared. Tesseract misreads bold signature glyphs, so each
    # band is classified by shape: holes and the width of its foot.
    def stacked_signature_digits(pixels, width, x0, x1, line_pixels, scale, _directory)
      spacing = 24 * scale
      y0 = line_pixels.first - spacing.round
      y1 = line_pixels.last + spacing.round
      crop_width = x1 - x0 + 1
      rows = (y0..y1).map { |y| (x0..x1).map { |x| pixels.getbyte(y * width + x) < 128 } }
      clear_staff_rows(rows, crop_width)
      bands = []
      rows.each_with_index do |ink, index|
        next unless ink.any?

        bands << [ index, index ] if bands.empty? || bands.last[1] < index - 1
        bands.last[1] = index
      end
      bands.select! { |first, last| last - first >= spacing * 0.8 }
      bands = split_touching_band(bands, line_pixels[2] - y0) if bands.length == 1
      return unless bands.length == 2

      bands.map do |first, last|
        columns = (0...crop_width).select { |column| rows[first..last].any? { |ink| ink[column] } }
        # Every row in a band contains ink, including bands split at the middle.
        signature_digit_shape(rows[first..last].map { |ink| ink[columns.first..columns.last] })
      end
    end

    # Blanks staff-line rows, keeping a glyph's strokes where ink continues
    # straight through the line from above and below.
    def clear_staff_rows(rows, crop_width)
      line_rows = rows.each_index.select { |index| rows[index].count(true) > crop_width * 0.6 }
      line_rows.slice_when { |a, b| b != a + 1 }.each do |run|
        above = run.first - 1
        below = run.last + 1
        run.each do |index|
          rows[index] = rows[index].each_index.map do |column|
            above >= 0 && below < rows.length && rows[above][column] && rows[below][column]
          end
        end
      end
    end

    # Classifies a bold signature digit (2, 3, 4, 6 or 8) from a grid of ink.
    def signature_digit_shape(grid)
      height = grid.length
      width = grid.first.length
      return if height < 8 || width < 4

      holes = enclosed_regions(grid)
      return 8 if holes.length >= 2
      if holes.length == 1
        center = holes.first.sum { |row, _column| row }.fdiv(holes.first.length)
        return center > height / 2.0 ? 6 : 4
      end

      spans = grid.map { |ink| ink.any? ? ink.rindex(true) - ink.index(true) + 1 : 0 }
      # An open 4: a full-width crossbar low in the glyph with only the stem
      # below it.
      below = [ (height * 0.1).round, 2 ].max
      crossbar = (height * 0.5).round.upto((height * 0.85).round).any? do |row|
        row + below < height && spans[row] >= width * 0.9 && spans[row + below] <= width * 0.5
      end
      return 4 if crossbar

      foot_width = spans.last([ (height * 0.12).round, 2 ].max).max
      return 2 if foot_width >= width * 0.75
      return 4 if foot_width <= width * 0.45

      3
    end

    # White regions not connected to the grid's edge, ignoring specks.
    def enclosed_regions(grid)
      height = grid.length
      width = grid.first.length
      seen = Array.new(height) { Array.new(width, false) }
      regions = []
      height.times do |row|
        width.times do |column|
          next if grid[row][column] || seen[row][column]

          region = []
          edge = false
          stack = [ [ row, column ] ]
          seen[row][column] = true
          until stack.empty?
            r, c = stack.pop
            region << [ r, c ]
            edge ||= r.zero? || c.zero? || r == height - 1 || c == width - 1
            [ [ r - 1, c ], [ r + 1, c ], [ r, c - 1 ], [ r, c + 1 ] ].each do |nr, nc|
              next if nr.negative? || nc.negative? || nr >= height || nc >= width || grid[nr][nc] || seen[nr][nc]

              seen[nr][nc] = true
              stack << [ nr, nc ]
            end
          end
          regions << region if !edge && region.length >= 4
        end
      end
      regions
    end

    def split_touching_band(bands, middle)
      first, last = bands.first
      return bands unless middle.between?(first + 4, last - 4)

      [ [ first, middle - 1 ], [ middle + 1, last ] ]
    end

    def align_first_raster_measure(system)
      return unless system && system[:bars].length >= 2

      first_event = system[:events].min_by { |event| event[:x] }
      return unless first_event

      candidate = first_event[:x] - 6
      system[:bars][0] = candidate if candidate > system[:bars][0] && candidate < system[:bars][1]
    end

    def raster_signature_digit(pixels, width, x0, y0, x1, y1, directory, label)
      crop_width = x1 - x0 + 1
      crop_height = y1 - y0 + 1
      return if crop_width <= 0 || crop_height <= 0

      [ 100, 80, 120 ].each_with_index do |threshold, index|
        binary = "\xff".b * (crop_width * crop_height)
        crop_height.times do |row|
          crop_width.times do |column|
            value = pixels.getbyte((y0 + row) * width + x0 + column)
            binary.setbyte(row * crop_width + column, 0) if value < threshold
          end
        end
        # Staff lines crossing the digit confuse Tesseract; clear rows that
        # are nearly all ink.
        crop_height.times do |row|
          line = binary.byteslice(row * crop_width, crop_width)
          binary[row * crop_width, crop_width] = "\xff".b * crop_width if line.count("\x00") > crop_width * 0.6
        end
        image_path = File.join(directory, "time-signature-#{label}-#{index}.png")
        Vips::Image.new_from_memory(binary, crop_width, crop_height, 1, :uchar)
          .resize(3.0, kernel: :nearest)
          .write_to_file(image_path)
        output, _error, status = PdfCommand.capture3(
          "tesseract", image_path, "stdout", "--psm", "10", "-c", "tessedit_char_whitelist=23468"
        )
        next unless status.success?

        value = output[/[23468]/].to_i
        return value if value.positive?
      end
      nil
    end

    def apply_raster_metadata_fallbacks(score, pages, systems = [])
      texts = pages.flat_map { |page| page[:texts] }.map { |item| item[:text].to_s }.join(" ")
      if score[:tuning_label].to_s.empty? && texts.match?(/\(?g\s+tuning\)?/i)
        score[:tuning_label] = "gDGBD"
        score[:warnings] << "The raster PDF identified G tuning; confirm the printed tuning before publishing."
        score[:warnings].delete("The PDF tuning label was not recognized; review the imported tuning.")
      end

      score[:sections] = deduplicate_metadata(systems.flat_map do |system|
        sections_for_system(system, confident_texts(pages[system[:page]][:texts]) { |label| known_section_label?(label) })
      end)
      score[:chords] = deduplicate_metadata(systems.flat_map do |system|
        chords_for_system(system, confident_texts(pages[system[:page]][:texts]) { |label| !normalize_chord(label).empty? })
      end)
      score[:chord_diagrams] = pages.flat_map { |page| page[:raster_chord_diagrams].to_a }
        .uniq { |diagram| diagram[:name] }
      score[:notes] = score[:notes].to_a.uniq do |note|
        note.values_at(:measure, :position, :string, :fret, :dead, :ghost)
      end
      grace_slides = score[:notes].to_a.filter_map do |note|
        next unless note[:grace_note_fret] && note[:grace_note_technique] != "pull-off"

        { measure: note[:measure], position: note[:position], string: note[:string], type: "slide-in", label: "/",
          confidence: "high" }
      end
      raster_slides = score[:notes].to_a.filter_map do |note|
        next unless note[:raster_slide]

        { measure: note[:measure], position: note[:position], string: note[:string], type: "slide", label: "s",
          confidence: "high", raster: true }
      end
      score[:techniques] = score[:techniques].to_a + grace_slides + raster_slides
      score[:techniques] = score[:techniques].to_a + score[:notes].to_a.filter_map do |note|
        next unless note[:raster_pull_off]

        { measure: note[:measure], position: note[:position], string: note[:string], type: "pull-off", label: "p",
          confidence: "high", raster: true }
      end
      score[:techniques] = score[:techniques].to_a.filter do |technique|
        technique[:type] == "slide-in" ||
        technique[:type] == "slide" && technique[:raster] && technique_pair_exists?(technique, score[:notes].to_a) ||
          %w[hammer-on pull-off].include?(technique[:type]) && technique_pair_valid?(technique, score[:notes].to_a)
      end
      score[:fingerings] = score[:fingerings].to_a
      score[:endings] = score[:endings].to_a
      score[:repeats] = score[:repeats].to_a
      score[:ties] = []
      score[:tempo] = nil
      score[:warnings].reject! { |warning| warning.match?(/PDF legato mark\(s\)/) }
      score[:warnings].delete("PDF chord names are preserved without chord voicings or diagrams.") if score[:chord_diagrams].any?
      score[:warnings].delete("No chord names were confidently associated with tablature measures.") unless score[:chords].empty?
      missing = [ ("lyrics" if score[:lyrics].to_s.empty?), ("chord diagrams" if score[:chord_diagrams].to_a.empty?), ("techniques" if score[:techniques].empty?) ].compact
      listed = missing.length == 1 ? missing.first : "#{missing[0..-2].join(", ")} and #{missing.last}"
      score[:warnings] << "Only clearly read chord names and section labels were imported from the scan; #{listed} are not imported yet. Verify them against the scan." if missing.any?
      score
    end

    # Recovers the chord diagrams printed above the tablature. A scan carries
    # no paths, so the grid is measured from the pixels: the fret bars are rows
    # of ink 8-24 pt wide stacked 3-8 pt apart, the string bars are columns of
    # ink 18-30 pt tall 3-8 pt across, and the dots are small round blobs
    # centred on a string. They reach the shared detector as the segments and
    # curve boxes a vector page carries, so both paths read a diagram the same
    # way. The chord name is read from a crop of the band above each grid: the
    # page-wide read drops the small labels printed between diagrams.
    def raster_chord_diagrams(pixels, width, height, page, scale_x, scale_y, texts, directory: nil)
      segments = raster_diagram_segments(pixels, width, height, page, scale_x, scale_y)
      return [] if segments.empty?

      # The label crops are laid out per grid, and Tesseract's read of the atlas
      # depends on its tiles, so they keep the shared finder's full list.
      grids = Tef2::PdfRecognizer.instance_method(:chord_diagram_grids).bind_call(self, segments)
        .select { |grid| grid[:left].positive? }.first(MAX_DIAGRAM_GRIDS)
      return [] if grids.empty?

      dots = grids.map { |grid| raster_diagram_dots(grid, page, pixels, width, scale_x, scale_y) }
      labels = raster_diagram_labels(grids, dots, page, pixels, width, scale_x, scale_y, directory)
      markers = dots.flat_map { |list| list.flat_map { |dot| raster_diagram_marker_boxes(dot) } }
      chord_diagrams_for_page(texts_outside_labels(texts, labels) + labels, segments, markers)
    end

    # The shared grid finder also reads the first three string lines of a
    # four-string grid as a grid of their own. A banjo diagram has at least four
    # strings, so a grid of fewer lines that lies inside a longer grid on the
    # same top and bottom is that shorter read, and is dropped.
    def chord_diagram_grids(segments)
      found = super
      found.reject do |grid|
        grid[:columns].length < DIAGRAM_MIN_STRINGS &&
          found.any? { |other| shorter_read?(grid, other) }
      end
    end

    # True when grid's string lines are all lines of other, a longer grid on the
    # same top and bottom.
    def shorter_read?(grid, other)
      other[:columns].length > grid[:columns].length &&
        (other[:top] - grid[:top]).abs <= 1 && (other[:bottom] - grid[:bottom]).abs <= 1 &&
        grid[:columns].all? { |x| other[:columns].any? { |y| (x - y).abs < 0.5 } }
    end

    # Rows of ink 8-24 pt wide, grouped into the fret bars of a grid, with the
    # string bars that span them. A row whose ink covers the page is a staff
    # line: staff lines are far longer than any diagram, so those rows are
    # skipped whole.
    def raster_diagram_segments(pixels, width, height, page, scale_x, scale_y)
      min_run = (DIAGRAM_BAR_PT[0] / scale_x).floor
      max_run = (DIAGRAM_BAR_PT[1] / scale_x).ceil
      rows = []
      (0...height).each do |y|
        runs = raster_ink_runs(pixels.byteslice(y * width, width), min_run)
        next if runs.any? { |first_x, last_x| last_x - first_x >= width * MIN_LINE_RUN_RATIO }

        runs.each { |first_x, last_x| rows << [ first_x, last_x, y ] if last_x - first_x < max_run }
      end
      raster_diagram_stacks(rows, scale_x, scale_y).flat_map do |stack|
        raster_diagram_bar_segments(page, stack, scale_x, scale_y) +
          raster_diagram_string_segments(pixels, width, page, stack, scale_x, scale_y)
      end
    end

    # Ink runs of at least min_length pixels in one row, as [ first_x, last_x ].
    def raster_ink_runs(row, min_length)
      runs = []
      position = 0
      while (match = RASTER_INK.match(row, position))
        position = match.end(0) + 1
        runs << [ match.begin(0), match.end(0) - 1 ] if match[0].length >= min_length
      end
      runs
    end

    # Rows of ink with the same ends are one bar; three or more bars stacked
    # 3-8 pt apart with the same ends are the fret bars of one grid.
    def raster_diagram_stacks(rows, scale_x, scale_y)
      bars = []
      rows.sort_by { |_first_x, _last_x, y| y }.each do |first_x, last_x, y|
        bar = bars.reverse.find do |candidate|
          y > candidate[:bottom] && y - candidate[:bottom] <= DIAGRAM_BAR_ROW_GAP &&
            (first_x - candidate[:x0]).abs <= DIAGRAM_EDGE_PIXELS && (last_x - candidate[:x1]).abs <= DIAGRAM_EDGE_PIXELS
        end
        if bar
          bar[:bottom] = y
        else
          bars << { x0: first_x, x1: last_x, top: y, bottom: y }
        end
      end
      stacks = []
      bars.each do |bar|
        center = (bar[:top] + bar[:bottom]) / 2.0
        thin = bar[:bottom] - bar[:top] < DIAGRAM_BAR_EDGE_ROWS
        stack = stacks.reverse.find do |candidate|
          last = candidate[:bars].last
          gap = (bar[:top] - last[:bottom]) * scale_y
          minimum = thin || last[:bottom] - last[:top] < DIAGRAM_BAR_EDGE_ROWS ? DIAGRAM_BAR_EDGE_GAP_PT : DIAGRAM_SPACING_PT[0]
          # A barre printed over the top bar merges their ink, so the two bars
          # do not share exact ends: a bar joins the stack when it covers most
          # of its width.
          overlap = [ bar[:x1], candidate[:x1] ].min - [ bar[:x0], candidate[:x0] ].max
          narrowest = [ bar[:x1] - bar[:x0], candidate[:x1] - candidate[:x0] ].min
          gap.between?(minimum, DIAGRAM_CHAIN_PT) && overlap >= DIAGRAM_BAR_OVERLAP_RATIO * narrowest
        end
        if stack
          stack[:bars] << bar
          stack[:bottom] = center
          stack[:x0] = bar[:x0] if bar[:x0] < stack[:x0]
          stack[:x1] = bar[:x1] if bar[:x1] > stack[:x1]
        else
          stacks << { x0: bar[:x0], x1: bar[:x1], top: center, bottom: center, bars: [ bar ] }
        end
      end
      stacks.select { |stack| stack[:bars].length >= 3 && (stack[:bottom] - stack[:top]) * scale_y <= DIAGRAM_RISE_PT[1] }
    end

    # One segment per fret bar. The barre's outline is one row thick, and the
    # shared detector needs both of its edges, exactly as the vector's stroked
    # barre rect supplies them, so a thin bar is reported twice.
    def raster_diagram_bar_segments(page, stack, scale_x, scale_y)
      stack[:bars].flat_map do |bar|
        thin = bar[:bottom] - bar[:top] < DIAGRAM_BAR_EDGE_ROWS
        rows = thin ? [ (bar[:top] + bar[:bottom]) / 2.0, bar[:bottom] + DIAGRAM_BAR_BORDER_ROWS / 2.0 ] : [ (bar[:top] + bar[:bottom]) / 2.0 ]
        rows.map do |row|
          y = page.height - row * scale_y
          [ bar[:x0] * scale_x, y, (bar[:x1] + 1) * scale_x, y ]
        end
      end
    end

    # The grid's string bars: columns of ink that span the whole stack of fret
    # bars. A bar is 2-3 pixels wide, so neighbouring columns of one bar are
    # clustered into a single line.
    def raster_diagram_string_segments(pixels, width, page, stack, scale_x, scale_y)
      pad_x = (DIAGRAM_EDGE_PT / scale_x).round
      pad_y = (DIAGRAM_EDGE_PT / scale_y).round
      first_x = [ stack[:x0] - pad_x, 0 ].max
      last_x = [ stack[:x1] + pad_x, width - 1 ].min
      top = stack[:top].round
      bottom = stack[:bottom].round
      minimum = (bottom - top) - (2 * DIAGRAM_EDGE_PT / scale_y).round
      columns = (first_x..last_x).select do |x|
        span = raster_vertical_span(pixels, width, x, top - pad_y, bottom + pad_y)
        span && span[2] >= minimum
      end
      top_y = page.height - stack[:top] * scale_y
      bottom_y = page.height - stack[:bottom] * scale_y
      return [] unless (top_y - bottom_y).between?(DIAGRAM_RISE_PT[0], DIAGRAM_RISE_PT[1])

      cluster_pixels(columns, 1).map do |cluster|
        x = cluster.sum.fdiv(cluster.length) * scale_x
        [ x, top_y, x, bottom_y ]
      end
    end

    # The longest unbroken stretch of ink in one column, as [ first_y, last_y,
    # length ]; nil when the column is blank.
    def raster_vertical_span(pixels, width, x, first_y, last_y)
      first_y = [ first_y, 0 ].max
      last_y = [ last_y, pixels.length / width - 1 ].min
      best = nil
      start = nil
      (first_y..last_y).each do |y|
        if pixels.getbyte(y * width + x) < DARK_PIXEL
          start ||= y
        elsif start
          best = [ start, y - 1, y - start ] if best.nil? || y - start > best[2]
          start = nil
        end
      end
      best = [ start, last_y, last_y + 1 - start ] if start && (best.nil? || last_y + 1 - start > best[2])
      best
    end

    # The dots on the grid's strings. A dot is printed on its string, so its
    # ink runs into the grid; it shows as the stretch of rows where the ink
    # across the string is wider than the string bar. The open-string markers
    # are rings, so they give the top and bottom of the same circle.
    def raster_diagram_dots(grid, page, pixels, width, scale_x, scale_y)
      first_y = [ ((page.height - (grid[:top] + DIAGRAM_DOT_TOP_PT)) / scale_y).ceil, 0 ].max
      last_y = [ ((page.height - (grid[:bottom] - DIAGRAM_EDGE_PT)) / scale_y).ceil, pixels.length / width - 1 ].min
      return [] if last_y <= first_y

      min_width = (DIAGRAM_DOT_PT[0] / scale_x).ceil
      blobs = {}
      grid[:columns].each do |column|
        x = (column / scale_x).round
        runs = (first_y..last_y).map { |y| raster_row_run(pixels, width, y, x) }
        raster_row_blobs(runs, first_y, min_width).each { |blob| blobs[[ blob[:first_y], blob[:first_x], blob[:width] ]] = blob }
      end
      blobs.values.flat_map { |blob| raster_diagram_blob_dots(blob, grid, page, scale_x, scale_y) }
    end

    # The ink run across one row that covers x, as [ first_x, last_x ]; nil
    # when x is blank.
    def raster_row_run(pixels, width, y, x)
      return nil unless x.between?(0, width - 1) && pixels.getbyte(y * width + x) < DARK_PIXEL

      base = y * width
      first = x
      first -= 1 while first.positive? && pixels.getbyte(base + first - 1) < DARK_PIXEL
      last = x
      last += 1 while last < width - 1 && pixels.getbyte(base + last + 1) < DARK_PIXEL
      [ first, last ]
    end

    # Rows in order whose runs are at least min_width wide, grouped into blobs
    # of touching rows that are at least min_width tall.
    def raster_row_blobs(runs, first_y, min_width)
      groups = []
      runs.each_with_index do |run, index|
        next unless run && run[1] - run[0] + 1 >= min_width

        group = groups.last
        if group && index - group[:last] == 1
          group[:last] = index
          group[:left] = [ group[:left], run[0] ].min
          group[:right] = [ group[:right], run[1] ].max
        else
          groups << { first: index, last: index, left: run[0], right: run[1] }
        end
      end
      merged = []
      groups.each do |group|
        last = merged.last
        if last && group[:first] - last[:last] <= DIAGRAM_MERGE_GAP && (group[:left] - last[:left]).abs <= DIAGRAM_EDGE_PIXELS &&
           (group[:right] - last[:right]).abs <= DIAGRAM_EDGE_PIXELS
          last[:last] = group[:last]
        else
          merged << group
        end
      end
      merged.filter_map do |group|
        rows = group[:last] - group[:first] + 1
        next if rows < min_width

        { first_y: first_y + group[:first], rows: rows, first_x: group[:left], width: group[:right] - group[:left] + 1 }
      end
    end

    # One blob is one dot when it is small and round. A blob as wide as the
    # grid is the bar TablEdit draws when every string stops at the same fret,
    # and that reads as one dot on each string.
    def raster_diagram_blob_dots(blob, grid, page, scale_x, scale_y)
      width = blob[:width] * scale_x
      height = blob[:rows] * scale_y
      return [] unless height.between?(DIAGRAM_DOT_PT[0], DIAGRAM_DOT_PT[1])

      y = page.height - (blob[:first_y] + (blob[:rows] - 1) / 2.0) * scale_y
      return [] unless y.between?(grid[:bottom] - 2, grid[:top] + DIAGRAM_DOT_CENTER_PT)

      box = [ blob[:first_x] - DIAGRAM_EDGE_PIXELS, blob[:first_y] - DIAGRAM_EDGE_PIXELS,
        blob[:width] + 2 * DIAGRAM_EDGE_PIXELS, blob[:rows] + 2 * DIAGRAM_EDGE_PIXELS ]
      if width > DIAGRAM_DOT_PT[1]
        return [] unless blob[:rows] > DIAGRAM_BAR_BORDER_ROWS + 2

        barre_y = page.height - (blob[:first_y] + DIAGRAM_BAR_BORDER_ROWS + (blob[:rows] - DIAGRAM_BAR_BORDER_ROWS - 1) / 2.0) * scale_y
        return [] unless barre_y.between?(grid[:bottom] + 1, grid[:top] - 1)

        return grid[:columns].map { |column| { x: column, y: barre_y, width: DIAGRAM_DOT_PT[1], height: height, box: box } }
      end

      x = (blob[:first_x] + (blob[:width] - 1) / 2.0) * scale_x
      return [] unless width.between?(DIAGRAM_DOT_PT[0], DIAGRAM_DOT_PT[1])
      return [] unless grid[:columns].any? { |column| (x - column).abs <= DIAGRAM_DOT_COLUMN_PT }

      [ { x: x, y: y, width: width, height: height, box: box } ]
    end

    # The vector diagram draws a dot as four curve segments, and the shared
    # detector groups the boxes of one circle. A raster dot is one blob, so its
    # four quadrants are reported the same way.
    def raster_diagram_marker_boxes(dot)
      half_width = dot[:width] / 2.0
      half_height = dot[:height] / 2.0
      [ -1.0, 1.0 ].flat_map do |vertical|
        [ -1.0, 1.0 ].map do |horizontal|
          {
            x: dot[:x] + horizontal * half_width / 2.0,
            y: dot[:y] + vertical * half_height / 2.0,
            width: half_width,
            height: half_height
          }
        end
      end
    end

    # The chord name above each grid, read from a crop of the band over the grid
    # with the grid's own dots blanked out: the open-string markers sit between
    # the label and the grid, and Tesseract reads them as letters. One crop per
    # grid, stacked into one image, keeps this a single Tesseract call.
    def raster_diagram_labels(grids, dots, page, pixels, width, scale_x, scale_y, directory)
      return [] unless directory && grids.any?

      tile_width = (DIAGRAM_LABEL_TILE_PT[0] / scale_x).round
      tile_height = DIAGRAM_LABEL_TARGET_ROWS
      pitch = tile_height + DIAGRAM_LABEL_TILE_GAP_ROWS
      bands = grids.each_with_index.map do |grid, index|
        raster_diagram_label_band(grid, dots[index], grids, page, pixels, width, scale_x, scale_y)
      end
      atlas = "\xff".b * (tile_width * pitch * grids.length)
      bands.each_with_index do |band, index|
        next unless band

        # TablEdit prints labels at several sizes; sampling each band onto a
        # fixed tile height gives Tesseract one text size to read.
        rows = band[:rows]
        columns = [ band[:columns], tile_width ].min
        tile_height.times do |target_row|
          source_row = band[:top] + (target_row * rows / tile_height.to_f).floor
          target = (index * pitch + target_row) * tile_width
          columns.times do |column|
            x = band[:left] + column
            pixel = source_row * width + x
            value = band[:hidden].include?(pixel) ? 255 : pixels.getbyte(pixel)
            atlas.setbyte(target + column, value < OCR_PIXEL ? 0 : 255)
          end
        end
      end
      image_path = File.join(directory, "chord-labels.png")
      Vips::Image.new_from_memory(atlas, tile_width, pitch * grids.length, 1, :uchar)
        .resize(DIAGRAM_LABEL_SCALE, kernel: :nearest)
        .write_to_file(image_path)
      output, _error, status = PdfCommand.capture3("tesseract", image_path, "stdout", "--psm", "6", "tsv")
      return [] unless status.success?

      lines = Hash.new { |hash, key| hash[key] = [] }
      output.lines.drop(1).each do |row|
        fields = row.chomp.split("\t", -1)
        next unless fields.length >= 12

        text = fields[11].to_s.strip
        next if text.empty? || fields[10].to_f < DIAGRAM_LABEL_WORD_CONFIDENCE

        tile = ((fields[7].to_f + fields[9].to_f / 2) / DIAGRAM_LABEL_SCALE / pitch).floor
        lines[tile] << [ fields[6].to_f, text ]
      end
      lines.filter_map do |tile, words|
        band = bands[tile]
        next unless band

        # A band can carry a noise word beside the label, so the name is the
        # longest run of words, left to right, that spells a chord name.
        ordered = words.sort_by(&:first).map { |word| word[1] }
        name = (1..ordered.length).map do |count|
          raster_diagram_label_name(ordered.first(count).join(" "))
        end.reject(&:empty?).last
        next if name.nil? || name.empty?

        sign = raster_diagram_sign(band, words)
        next if sign == :unclear

        {
          x: (band[:left] + band[:width] / 2.0) * scale_x,
          y: page.height - (band[:top] + band[:bottom]) / 2.0 * scale_y,
          text: raster_diagram_add_sign(name, sign)
        }
      end
    end

    # The page-wide read of a label the crop has already read: its near-copy
    # (a flat sign read differently) would win the nearest-label pick.
    def texts_outside_labels(texts, labels)
      texts.reject do |text|
        labels.any? { |label| (text[:x] - label[:x]).abs <= DIAGRAM_LABEL_DUPLICATE_PT && (text[:y] - label[:y]).abs <= 3 }
      end
    end

    # The diagram font's j reads as an i, so a label one character away from a
    # chord name is repaired to it. A label further away is dropped, never
    # guessed.
    def raster_diagram_label_name(text)
      cleaned = text.gsub(/[^A-Za-z0-9#b ]/, " ").squeeze(" ").strip
      name = normalize_chord(cleaned)
      return name unless name.empty?

      # A sharp or flat read as a stray letter after the root ("Fi Maj", "Ft
      # Maj") keeps its root; the accidental is then read from the ink.
      glyph_root = cleaned.match(/\A([A-Ga-g])[itlLhé|!]\s+(\S.*)\z/)
      return normalize_chord("#{glyph_root[1]} #{glyph_root[2]}") if glyph_root

      # A suffix printed in capitals ("GSUS") is the same chord as "Gsus".
      capitals = cleaned.match(/\A([A-Ga-g][#b]?)\s*([A-Z]{2,4})\z/)
      return normalize_chord("#{capitals[1]} #{raster_diagram_suffix_case(capitals[2])}") if capitals

      root, suffix = cleaned.split(" ", 2)
      return "" unless root&.match?(/\A[A-Ga-g][#b]?\z/) && suffix

      # "Maj" and "maj" are one candidate, not an ambiguous pair.
      candidates = DIAGRAM_SUFFIXES.select { |candidate| chord_label_close?(suffix, candidate) }.uniq(&:downcase)
      return "" unless candidates.length == 1

      normalize_chord("#{root} #{candidates.first}")
    end

    # A capitalised suffix in the case the chord names use.
    def raster_diagram_suffix_case(suffix)
      { "MAJ" => "Maj", "MIN" => "Min" }.fetch(suffix, suffix.downcase)
    end

    # The accidental printed between a label's root letter and its suffix, read
    # from the ink of the band's components: :none when nothing sits there,
    # "#" or "b" when the ink is one sign, :unclear when something sits there
    # but is neither shape, so the label is dropped rather than guessed.
    def raster_diagram_sign(band, words)
      components = band[:components]
      return :none if components.nil? || components.empty?

      return :none if words.any? { |_atlas_x, text| text.match?(DIAGRAM_MERGED_WORD) }

      root = components.min_by { |component| component[:left] }
      offset = band[:mask_offset]
      # The suffix starts at the first word after the root that is a suffix or
      # at least two characters long: a sign misread as one character is skipped.
      ordered = words.sort_by(&:first)
      after = ordered.drop(1).map { |atlas_x, text| [ atlas_x / DIAGRAM_LABEL_SCALE + offset, text ] }
      suffix = after.find { |_x, text| text.match?(DIAGRAM_SUFFIX_WORD) || text.length >= 2 }
      suffix_x = suffix&.first
      # A sign can touch the root letter, so every other component left of
      # the suffix is a candidate; the suffix's own estimated start has slack.
      signs = components.reject { |component| component.equal?(root) }.select do |component|
        suffix_x.nil? || component[:left] < suffix_x - DIAGRAM_SUFFIX_SLACK_COLUMNS
      end
      # Ink beside the root is a sign only when the read shows one: a glyph
      # in the root's word or a word between root and suffix. Without that
      # evidence, a clash of ring or letter ink is not a sign.
      root_word = ordered.first&.last.to_s
      between = after.reject { |x, _text| suffix_x && x >= suffix_x }
      evidence = root_word.match?(DIAGRAM_ROOT_GLYPH) || between.any?
      return :none unless evidence
      return :unclear if signs.empty?

      raster_diagram_accidental(signs.flat_map { |component| component[:cells] }, band[:mask_width]) || :unclear
    end

    # "b" for a flat: one stem down the left side of the sign, with a closed
    # bowl in its lower half. "#" for a sharp: two bars crossing the sign, and
    # no stem down the left side. Cells are indexes into a row-major mask.
    def raster_diagram_accidental(cells, width)
      rows = cells.map { |cell| cell / width }
      columns = cells.map { |cell| cell % width }
      top = rows.min
      left = columns.min
      height = rows.max - top + 1
      sign_width = columns.max - left + 1
      ink = cells.map { |cell| [ cell / width - top, cell % width - left ] }.to_set
      stem = (0...height).map { |y| ink.include?([ y, 0 ]) }
      stem_run = longest_true_run(stem)
      bars = (0...height).count { |y| longest_true_run((0...sign_width).map { |x| ink.include?([ y, x ]) }) >= ACCIDENTAL_BAR_RATIO * sign_width }
      if stem_run >= ACCIDENTAL_STEM_RATIO * height && raster_diagram_bowl?(ink, height, sign_width)
        "b"
      elsif bars >= 2 && stem_run < ACCIDENTAL_STEM_RATIO * height
        "#"
      end
    end

    # True when the sign encloses background in its lower half: the bowl of a flat.
    def raster_diagram_bowl?(ink, height, sign_width)
      outside = Set.new
      queue = (0...height).flat_map { |y| [ [ y, 0 ], [ y, sign_width - 1 ] ] } +
        (0...sign_width).flat_map { |x| [ [ 0, x ], [ height - 1, x ] ] }
      queue = queue.reject { |cell| ink.include?(cell) }
      until queue.empty?
        cell = queue.pop
        next if outside.include?(cell) || ink.include?(cell)

        outside << cell
        y, x = cell
        [ [ y - 1, x ], [ y + 1, x ], [ y, x - 1 ], [ y, x + 1 ] ].each do |ny, nx|
          queue << [ ny, nx ] if ny.between?(0, height - 1) && nx.between?(0, sign_width - 1)
        end
      end
      (height / 2...height).any? do |y|
        (0...sign_width).any? { |x| !ink.include?([ y, x ]) && !outside.include?([ y, x ]) }
      end
    end

    def longest_true_run(flags)
      flags.chunk_while { |a, b| a && b }.select { |run| run.first }.map(&:length).max.to_i
    end

    # Adds the sign read from the ink after the root letter: "F min" with "#" is
    # "F# min". A name that already carries an accidental is left as it is.
    def raster_diagram_add_sign(name, sign)
      return name unless sign.is_a?(String) && name.match?(/\A[A-G]( |\z)/)

      name.sub(/\A([A-G])/) { "#{Regexp.last_match(1)}#{sign}" }
    end

    # True when word and candidate differ by one substitution, one insertion,
    # or one deletion.
    def chord_label_close?(word, candidate)
      word = word.downcase
      candidate = candidate.downcase
      shorter, longer = word.length <= candidate.length ? [ word, candidate ] : [ candidate, word ]
      index = 0
      index += 1 while index < shorter.length && shorter[index] == longer[index]
      return true if index == shorter.length && longer.length - shorter.length <= 1
      return true if shorter.length == longer.length && shorter[(index + 1)..] == longer[(index + 1)..]

      shorter.length + 1 == longer.length && shorter[index..] == longer[(index + 1)..]
    end

    # The band above the grid that holds the chord name: the ink rows between
    # the top of the band and the first blank row, which is where the grid's
    # markers begin. A neighbouring grid's label can reach into this band, so
    # each ink component is kept only when its centre is not over another grid:
    # a label is centred on its own grid. A barre printed above the nut is
    # hidden too: it is the ink as wide as the grid, and its outline merges with
    # the letters.
    def raster_diagram_label_band(grid, grid_dots, grids, page, pixels, width, scale_x, scale_y)
      height = pixels.length / width
      neighbours = grids.reject { |other| other.equal?(grid) }
      left = [ ((grid[:left] - DIAGRAM_LABEL_SIDE_PT) / scale_x).floor, 0 ].max
      right = [ ((grid[:right] + DIAGRAM_LABEL_SIDE_PT) / scale_x).ceil, width - 1 ].min
      top = [ ((page.height - (grid[:top] + DIAGRAM_LABEL_PT[1])) / scale_y).floor, 0 ].max
      bottom = [ ((page.height - (grid[:top] + DIAGRAM_LABEL_PT[0])) / scale_y).ceil, height - 1 ].min
      return unless bottom > top && right > left

      first = (top..bottom).find { |y| raster_diagram_band_ink?(pixels, width, y, left, right, grid_dots) }
      return unless first

      gap = (first..bottom).find { |y| !raster_diagram_band_ink?(pixels, width, y, left, right, grid_dots) }
      last = gap ? gap - 1 : bottom
      grid_width = ((grid[:right] - grid[:left]) / scale_x).floor
      hidden = Set.new
      (first..last).each do |y|
        raster_diagram_barre_runs(pixels.byteslice(y * width, width), left, right, grid_width).each do |x0, x1|
          (x0..x1).each { |x| hidden << y * width + x }
        end
      end
      band_width = right - left + 1
      rows = last - first + 1
      mask = Array.new(band_width * rows, false)
      (first..last).each do |y|
        (left..right).each do |x|
          mask[(y - first) * band_width + (x - left)] =
            raster_diagram_pixel_ink?(pixels, width, x, y, grid_dots) && !hidden.include?(y * width + x)
        end
      end
      components = raster_band_components(mask, band_width, rows)
      rejected, kept = components.partition do |component|
        centre = (left + (component[:left] + component[:right]) / 2.0) * scale_x
        neighbours.any? { |other| centre.between?(other[:left], other[:right]) }
      end
      rejected.each do |component|
        component[:cells].each { |cell| hidden << (first + cell / band_width) * width + left + cell % band_width }
      end
      return if kept.empty?

      columns = kept.flat_map { |component| (component[:left]..component[:right]).to_a }
      { top: first, bottom: last, left: left + columns.min, width: columns.max - columns.min + 1,
        rows: rows, columns: columns.max - columns.min + 1, hidden: hidden,
        components: kept, mask_width: band_width, mask_offset: columns.min }
    end

    # Ink components of a band mask, each as its band-local cells and the
    # leftmost and rightmost columns they cover. A band is one label tall, so
    # a plain flood fill is enough.
    def raster_band_components(mask, width, height)
      seen = Array.new(mask.length, false)
      components = []
      mask.each_index do |start|
        next if seen[start] || !mask[start]

        seen[start] = true
        stack = [ start ]
        cells = []
        until stack.empty?
          cell = stack.pop
          cells << cell
          current_y, current_x = cell.divmod(width)
          [ [ current_x - 1, current_y ], [ current_x + 1, current_y ],
            [ current_x, current_y - 1 ], [ current_x, current_y + 1 ] ].each do |neighbor_x, neighbor_y|
            next unless neighbor_x.between?(0, width - 1) && neighbor_y.between?(0, height - 1)

            neighbor = neighbor_y * width + neighbor_x
            next if seen[neighbor] || !mask[neighbor]

            seen[neighbor] = true
            stack << neighbor
          end
        end
        xs = cells.map { |cell| cell % width }
        components << { cells: cells, left: xs.min, right: xs.max }
      end
      components
    end

    # Ink runs in the band at least as wide as the grid: the barre's outline.
    def raster_diagram_barre_runs(row, left, right, grid_width)
      runs = []
      position = left
      while (match = RASTER_INK.match(row, position))
        break if match.begin(0) > right
        position = match.end(0) + 1
        runs << [ match.begin(0), match.end(0) - 1 ] if match.end(0) - match.begin(0) >= grid_width
      end
      runs
    end

    def raster_diagram_band_ink?(pixels, width, y, left, right, dots)
      (left..right).any? { |x| raster_diagram_pixel_ink?(pixels, width, x, y, dots) }
    end

    # Ink outside the grid's own dots: the markers printed above the nut sit in
    # the same band as the chord name.
    def raster_diagram_pixel_ink?(pixels, width, x, y, dots)
      return false if pixels.getbyte(y * width + x) >= OCR_PIXEL

      dots.none? do |dot|
        box = dot[:box]
        x.between?(box[0], box[0] + box[2] - 1) && y.between?(box[1], box[1] + box[3] - 1)
      end
    end

    # Scanned lyric text: whole lines Tesseract read on the printed lyric page
    # (TablEdit's "Notes" page, headed "LYRICS & CHORDS") or on a page with no
    # tablature. Words inside a staff band are fret digits, fingering letters
    # and technique labels, so they are never lyrics, and a line with a word
    # read below CONFIDENT_TEXT is dropped whole rather than partly guessed.
    def lyrics(pages)
      collected = []
      lyrics_started = false
      pages.each do |page|
        heading_y, lines = split_lyric_heading(raster_lyric_lines(page))
        if heading_y
          lyrics_started = true
          collected.concat(ordered_lyric_lines(raster_lyric_items(page, lines, maximum_y: heading_y)))
        elsif lyrics_started && page[:systems].to_a.empty?
          collected.concat(ordered_lyric_lines(raster_lyric_items(page, lines)))
        end
      end
      return join_raster_lyrics(collected) if collected.any?

      candidates = pages.filter_map do |page|
        next unless page[:systems].to_a.empty?

        body = raster_lyric_items(page, raster_lyric_lines(page))
        ordered_lyric_lines(body) if body.length >= 4
      end
      return nil unless candidates.any?

      join_raster_lyrics(candidates.first)
    end

    # Only the lines built from words on one row: Tesseract's own line groupings
    # and the single words repeat the same text at other granularities.
    def raster_lyric_lines(page)
      page[:texts].to_a.select { |item| item[:visual] }
    end

    # A printed heading may share its line with the first lyric line, so the
    # heading's y is returned with the lines and the heading line keeps only
    # the words after "LYRICS" (none for a heading alone).
    def split_lyric_heading(lines)
      heading_y = nil
      kept = lines.filter_map do |line|
        remainder = lyric_heading_remainder(line[:text])
        next line unless remainder

        heading_y = [ heading_y, line[:y] ].compact.max
        line.merge(text: remainder) unless remainder.empty?
      end
      [ heading_y, kept ]
    end

    # The words after a printed "LYRICS" or "LYRICS & CHORDS" heading, or nil
    # when the line has none. Uppercase only, so lyric text in mixed case is
    # never taken for the heading.
    def lyric_heading_remainder(text)
      return "" if lyric_heading?(text)

      text.to_s.match(/(?:\A|\s)LYRICS(?=\s|\z)(?:\s*&?\s*(?:AND\s+)?CHORDS\b)?/)&.post_match&.strip
    end

    def raster_lyric_items(page, lines, maximum_y: 735)
      bands = page[:systems].to_a.map do |system|
        margin = (system[:bottom] - system[:top]) / 4.0
        [ system[:top] - 2 * margin, system[:bottom] + margin ]
      end
      lines.select do |item|
        item[:y] <= maximum_y && item[:y] > 55 && item[:x] < 120 &&
          !item[:text].strip.empty? &&
          item[:confidence].to_f >= CONFIDENT_TEXT &&
          bands.none? { |low, high| item[:y].between?(low, high) } &&
          !lyric_heading?(item[:text]) && !fingering_letters?(item[:text]) &&
          normalize_chord(item[:text]).empty? && !item[:text].match?(/\A\d{1,2}\z/)
      end
    end

    # Top to bottom on the page; pages keep their own order, so a lyric section
    # printed over several pages stays in reading order.
    def ordered_lyric_lines(lines)
      lines.sort_by { |item| [ -item[:y], item[:x] ] }
    end

    def join_raster_lyrics(lines)
      value = lines.map { |item| item[:text].gsub(/\s+/, " ").strip }.reject(&:empty?).join("\n")
      value.empty? ? nil : value
    end

    # TablEdit prints its lyric page under "LYRICS & CHORDS"; OCR adds stray
    # punctuation, so only letters, "&" and spacing are compared.
    def lyric_heading?(text)
      cleaned = text.to_s.gsub(/[^A-Za-z&]+/, " ").gsub(/\s+/, " ").strip
      cleaned.match?(/\Alyrics(?:\s*(?:&|and)\s*chords)?\z/i)
    end

    # The fingering letters TablEdit prints under a staff read as a row of
    # single lowercase letters; lyric lines are words, and a chord row's
    # single-letter names are uppercase.
    def fingering_letters?(text)
      tokens = text.to_s.split(/\s+/).reject(&:empty?)
      tokens.any? && tokens.all? { |token| token.match?(/\A[a-z]\z/) }
    end

    # Scanned words Tesseract read confidently that also look like what the
    # caller wants (a chord name, a section label). Misread tab digits and
    # fingering rows turn into words too, so anything less sure is dropped.
    # Neighbouring words are judged as one phrase, so the G in "Key of G"
    # is not a chord and "2nd break" stays whole.
    def confident_texts(texts)
      phrases = texts.select { |item| item[:word] }.sort_by { |item| [ -item[:y], item[:x] ] }.each_with_object([]) do |word, list|
        phrase = list.last
        if phrase && (phrase[:y] - word[:y]).abs <= 3 && word[:x] - phrase[:right] <= PHRASE_GAP
          phrase[:text] = "#{phrase[:text]} #{word[:text]}"
          phrase[:right] = word[:x] + word[:width].to_f
          phrase[:confidence] = [ phrase[:confidence], word[:confidence] ].min
        else
          list << { x: word[:x], y: word[:y], text: word[:text], confidence: word[:confidence], right: word[:x] + word[:width].to_f }
        end
      end
      phrases.select do |phrase|
        phrase[:confidence] >= CONFIDENT_TEXT && yield(phrase[:text].gsub(/\s+/, " ").strip)
      end
    end

    def technique_pair_exists?(technique, notes)
      current = notes.find do |note|
        note[:measure] == technique[:measure] && note[:position] == technique[:position] && note[:string] == technique[:string]
      end
      return false unless current

      following = notes.find do |note|
        note[:string] == current[:string] && ([ note[:measure], note[:position] ] <=> [ current[:measure], current[:position] ]) == 1
      end
      following && following[:measure] - current[:measure] <= MAX_TECHNIQUE_MEASURE_GAP
    end
  end
end
