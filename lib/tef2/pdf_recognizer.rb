# frozen_string_literal: true

require "pdf/reader"
require "set"
require "stringio"

require "tef2/beam_rhythm"
require "tef2/pdf_command"

module Tef2
  # Recognizes the positioned text and tablature geometry in vector PDFs.
  #
  # A rendered PDF cannot retain every source-score detail, so this recognizer
  # deliberately returns a bounded score model and explicit warnings for the
  # information that must be inferred.
  class PdfRecognizer
    include BeamRhythm

    class Error < StandardError; end

    MAX_PDF_SIZE = 10_000_000
    MAX_PAGES = 64
    MEASURE_TICKS = 1024
    POSITION_STEP = 128
    POSITION_LEFT_MARGIN_RATIO = 0.08
    POSITION_RIGHT_MARGIN_RATIO = 0.02
    STAFF_LINE_LENGTH = 60
    # A fallback route's reading must have this many notes per staff system the
    # text route found, or it is not taken as the page's tablature.
    MIN_NOTES_PER_FALLBACK_SYSTEM = 8
    # The text route's own reading needs this many notes per staff system (on
    # pages with more than one system).
    MIN_NOTES_PER_TEXT_SYSTEM = 3
    # A filled rectangle this narrow and this tall is read as a barline.
    BARLINE_MAX_WIDTH = 3.0
    BARLINE_MIN_HEIGHT = 20.0
    CLOSING_BAR_STROKE_GAP = 6.0
    # A measure number printed under the staff is set smaller than the frets
    # (about 7.3 pt against 8.8 pt in one print); a run under this share of the
    # fret size is not a fret that could hide a barline.
    MEASURE_NUMBER_SIZE_RATIO = 0.9
    # Barline strokes closer than this are one boundary (see staff_systems).
    BARLINE_CLUSTER_GAP = 10.0
    # A filled and a stroked bar closer than this are the same mark.
    BARLINE_COINCIDENT_GAP = 1.5
    # Staff height (top line to bottom line): tablature is about 27 pt, a
    # notation staff about 18 pt (a small tablature can reach 21 pt).
    NOTATION_MAX_STAFF_HEIGHT = 19.0
    TABLATURE_MIN_STAFF_HEIGHT = 24.0
    # A one-measure closing system can be under 60pt wide, and a digit
    # breaks its staff line into shorter pieces; pieces on one line are
    # joined before the system width is checked. Chord-diagram grids are
    # about 20pt wide.
    MIN_SYSTEM_LINE_LENGTH = 40
    MIN_STAFF_SEGMENT_LENGTH = 10
    # A digit can break a staff line into pieces shorter than that (a one-digit
    # fret leaves a 7.8 pt piece between two 4.8 pt gaps), so pieces are kept
    # down to this length when they are joined into a line.
    MIN_STAFF_PIECE_LENGTH = 2.0
    STAFF_LINE_MAX_THICKNESS = 0.5
    BEAM_MAX_THICKNESS = 1.6
    FILLED_BEAM_LEVEL_GAP = 4.5
    # Guitar Pro notation: a notation staff within this gap above a tab staff is its partner.
    NOTATION_PARTNER_GAP = 40
    # Beam windows read below a staff's top line; this offset reads above its bottom line.
    ABOVE_STAFF_TOP_OFFSET = 32
    QUARTER_TICKS_FOR_NOTATION = 256
    TRIPLET_ASSIGNMENT_LIMIT = 16_384
    PLAIN_TIME_DIGIT_SIZE = 12
    BEAM_MIN_LENGTH = 6
    MAX_STAFF_LINE_GAP = 24
    MAX_SYSTEM_EDGE_VARIANCE = 8
    MAX_MULTI_DIGIT_FRET_GAP = 6.5
    TIME_SIGNATURE_CODES = (33..37).freeze
    # The Guitar Pro symbol font ("Guitar Pro 5", "Guitar-Pro-5", subset names
    # carry a prefix) draws fret digit n at code 0x21 + n.
    GUITAR_PRO_FONT_NAME = /Guitar[- ]?Pro/i
    GUITAR_PRO_DIGIT_CODES = (0x21..0x2A).freeze
    PDF_REST_GLYPHS = [ "\uF051" ].freeze
    # SMuFL rests in a music font (Bravura). The values are powers of two
    # relative to a quarter note; negative values represent half and whole
    # rests, which last longer than a quarter.
    SMUFL_REST_BEAM_COUNTS = {
      "\uE4E3" => -2, "\uE4E4" => -1, "\uE4E5" => 0,
      "\uE4E6" => 1, "\uE4E7" => 2, "\uE4E8" => 3
    }.freeze
    # SMuFL time-signature digits: U+E080 is zero, one code point per digit.
    SMUFL_TIME_DIGITS = (0xE080..0xE089).freeze
    # TablEdit lays a measure out on a grid of its smallest subdivision. Its
    # notation scale is fixed, so a 16th-note grid cell is under 15pt wide and
    # an 8th-note cell is wider. A measure whose events reach the closing
    # barline is full, and its cell count times the cell duration is its
    # duration, which gives the numerator for the printed denominator.
    GRID_CELL_TICKS = MEASURE_TICKS / 16
    WIDE_GRID_CELL_PX = 15.0
    MIN_FULL_MEASURE_FILL = 0.95
    MAX_FULL_MEASURE_FILL = 1.06

    SECTION_LABELS = %w[
      intro verse verses chorus bridge high\ solo low\ solo solo outro tag break ending
    ].to_set.freeze

    TECHNIQUE_LABELS = {
      "h" => "hammer-on",
      "ho" => "hammer-on",
      "hammeron" => "hammer-on",
      "p" => "pull-off",
      "po" => "pull-off",
      "pulloff" => "pull-off",
      "p/o" => "pull-off",
      "slide" => "slide",
      "sl" => "slide",
      "s" => "slide",
      "bend" => "bend",
      "b" => "bend",
      "r" => "rake",
      "rake" => "rake",
      "t" => "thumb",
      "thumb" => "thumb"
    }.freeze
    MAX_TECHNIQUE_MEASURE_GAP = 3

    # Glyph widths (font units) of the Tef265 sharp sign; the flat is 198.
    SHARP_SIGN_WIDTHS = [ 211, 260 ].freeze

    class PageReceiver < PDF::Reader::PageTextReceiver
      attr_reader :segments, :staff_rules, :barline_rects, :beam_rects, :stem_rects, :time_signature_symbols, :smufl_time_symbols, :plain_time_symbols, :curve_boxes

      def initialize
        super
        @segments = []
        # Hairline filled rectangles: staff lines only. Beams and chord grids
        # read @segments, so these stay out of them.
        @staff_rules = []
        # Filled rectangles read as barlines. A staff with no stroked barline
        # (Qt, Ghostscript) falls back to these; a stroked staff keeps its own.
        @barline_rects = []
        # Filled horizontal bars (beams, and staff-line pieces too): their
        # stems and beams are the rhythm evidence TablEdit prints as fills.
        @beam_rects = []
        # Thin filled vertical bars: stems drawn as fills (Guitar Pro prints).
        @stem_rects = []
        @flat_symbols = []
        @time_signature_symbols = []
        @smufl_time_symbols = []
        # Guitar Pro prints the signature as two plain digits in a large size.
        @plain_time_symbols = []
        @curve_boxes = []
        @pending = nil
        @subpath = nil
      end

      attr_reader :flat_symbols

      def show_text(string)
        origin = state.trm_transform_point(0, 0)
        if string == "!"
          @flat_symbols << { x: origin.x, y: origin.y, text: string, sharp: sharp_sign? }
        end
        if string.length == 1 && TIME_SIGNATURE_CODES.cover?(string.ord) && state.respond_to?(:current_font)
          @time_signature_symbols << {
            x: origin.x,
            y: origin.y,
            code: string.ord,
            font: state.current_font
          }
        end
        super
      end

      # pdf-reader decodes each glyph in internal_show_text (both Tj and TJ
      # arrive there), so the Guitar Pro digits are rewritten on the runs it
      # just appended. Guitar Pro 5 prints fret n in a symbol font at code
      # 0x21 + n (confirmed on printed fret numbers in several producers); the
      # subset fonts carry no glyph names, so the code is the only key.
      private def internal_show_text(string)
        guitar_pro = guitar_pro_font?
        @guitar_pro_print = true if guitar_pro
        first = @characters.length
        super
        (first...@characters.length).each do |index|
          run = @characters[index]
          if run.text.length == 1 && SMUFL_TIME_DIGITS.cover?(run.text.ord)
            @smufl_time_symbols << { x: run.x, y: run.y, digit: run.text.ord - SMUFL_TIME_DIGITS.first }
          elsif run.text.length == 1 && run.text.match?(/\A[2-9]\z/) && (run.font_size.to_f >= 14 || (guitar_pro && run.font_size.to_f >= PLAIN_TIME_DIGIT_SIZE))
            @plain_time_symbols << { x: run.x, y: run.y, digit: run.text.to_i }
          end
        end
        return unless guitar_pro

        (first...@characters.length).each do |index|
          run = @characters[index]
          @characters[index] = PDF::Reader::TextRun.new(run.x, run.y, run.width, run.font_size, guitar_pro_digits(run.text))
        end
      end

      def guitar_pro_digits(text)
        text.each_char.map do |char|
          GUITAR_PRO_DIGIT_CODES.cover?(char.ord) ? (char.ord - GUITAR_PRO_DIGIT_CODES.first).to_s : char
        end.join
      end

      # A Guitar Pro print's signatures are its stacked plain digits; TablEdit's
      # symbol decoder reads other glyphs there as signatures.
      def guitar_pro_print?
        @guitar_pro_print == true
      end

      def guitar_pro_font?
        state.current_font.basefont.to_s.match?(GUITAR_PRO_FONT_NAME)
      rescue StandardError
        false
      end

      # TablEdit's Tef265 font draws both accidentals of a chord name at code
      # 0x21 ("!"), in different subsets: the flat is 198 units wide, the sharp
      # 224. Over the Brainjo PDFs the narrow sign follows only A, B and E, the
      # wide one F, C, G, D and A.
      def sharp_sign?
        font = state.current_font
        font.basefont.to_s.end_with?("Tef265") && font.glyph_width(33).to_f.between?(SHARP_SIGN_WIDTHS.first, SHARP_SIGN_WIDTHS.last)
      rescue StandardError
        false
      end

      def time_signature
        time_signature_markers.first&.slice(:numerator, :denominator)
      end

      def time_signature_markers
        (tef_time_signature_markers + smufl_time_signature_markers).sort_by { |marker| [ -marker[:y], marker[:x] ] }
      end

      def tef_time_signature_markers
        time_signature_symbols.combination(2).filter_map do |first, second|
          next unless (second[:x] - first[:x]).abs <= 2
          next unless (second[:y] - first[:y]).abs.between?(8, 16)

          numerator, denominator = [ first, second ].sort_by { |symbol| -symbol[:y] }
          signature = time_signature_from_symbols(numerator, denominator)
          # The symbol decoder always returns a signature hash, with an
          # unknown numerator represented by nil inside it.
          signature.merge(x: (first[:x] + second[:x]) / 2.0, y: numerator[:y])
        end
      rescue StandardError
        []
      end

      # A music-font signature (Bravura) prints each digit as its own SMuFL
      # glyph, so a stacked pair gives both numbers.
      # A stacked pair of large plain digits (Guitar Pro's signature).
      def plain_time_signature_markers
        plain_time_symbols.combination(2).filter_map do |first, second|
          next unless (second[:x] - first[:x]).abs <= 2
          next unless (second[:y] - first[:y]).abs.between?(8, 16)

          numerator, denominator = [ first, second ].sort_by { |symbol| -symbol[:y] }
          next unless [ 2, 4, 8 ].include?(denominator[:digit])

          { numerator: numerator[:digit], denominator: denominator[:digit],
            x: (first[:x] + second[:x]) / 2.0, y: numerator[:y] }
        end
      end

      def smufl_time_signature_markers
        smufl_time_symbols.combination(2).filter_map do |first, second|
          next unless (second[:x] - first[:x]).abs <= 2
          next unless (second[:y] - first[:y]).abs.between?(8, 16)

          numerator, denominator = [ first, second ].sort_by { |symbol| -symbol[:y] }
          { numerator: numerator[:digit], denominator: denominator[:digit],
            x: (first[:x] + second[:x]) / 2.0, y: numerator[:y] }
        end
      end

      # The numerator digit cannot be read from the subset notation font: 2, 3
      # and 4 share one ink box, so only the glyph identity (the numerator
      # printed with the same glyph as the denominator, which is the 4/4 case)
      # and the 6/8 pair are readable here. The numerator otherwise comes from
      # the measured durations of the measure that carries the signature.
      private def time_signature_from_symbols(numerator, denominator)
        return { numerator: 6, denominator: 8 } if numerator[:code] == 37 && denominator[:code] == 36

        denominator_value = denominator[:code] == 36 ? 8 : 4
        numerator_value = numerator[:code] == denominator[:code] ? 4 : nil
        { numerator: numerator_value, denominator: denominator_value }
      end

      # PageState#ctm_transform_point(x, y) truncates both coordinates to
      # integers, which flattens a thin rectangle (a 0.5 pt beam) to zero
      # height. A Point argument keeps the fractions.
      def ctm_point(x, y)
        state.ctm_transform_point(PDF::Reader::Point.new(x.to_f, y.to_f))
      end

      def begin_new_subpath(x, y)
        point = state.ctm_transform_point(x, y)
        @pending = [ point.x, point.y ]
        @subpath = [ @pending ]
      end

      def append_line(x, y)
        point = state.ctm_transform_point(x, y)
        if @pending
          x1, y1 = @pending
          @segments << [ x1, y1, point.x, point.y ]
        end
        @pending = nil
        @subpath << [ point.x, point.y ] if @subpath
      end

      # A rectangle ('re') is a closed four-corner path, which is how Qt
      # prints its barlines (a filled 're' followed by 'f'). Stroked boxes
      # end with 'S' and never reach record_filled_barline.
      def append_rectangle(x, y, width, height)
        @pending = nil
        @subpath = [ [ x, y ], [ x + width, y ], [ x + width, y + height ], [ x, y + height ] ].map do |px, py|
          point = ctm_point(px, py)
          [ point.x, point.y ]
        end
      end

      def close_subpath(*); @pending = nil; end
      def close_and_stroke_path(*); @pending = nil; @subpath = nil; end
      def stroke_path(*); @pending = nil; @subpath = nil; end
      def fill_path_with_nonzero(*); record_filled_barline; end
      def fill_path_with_even_odd(*); record_filled_barline; end
      def close_fill_stroke(*); record_filled_barline; end
      def close_fill_stroke_with_even_odd(*); record_filled_barline; end
      def fill_stroke(*); record_filled_barline; end
      def fill_stroke_with_even_odd(*); record_filled_barline; end
      def end_path(*); @pending = nil; @subpath = nil; end

      def append_curved_segment(*args); record_curve_box(args); end
      def append_curved_segment_initial_point_replicated(*args); record_curve_box(args); end
      def append_curved_segment_final_point_replicated(*args); record_curve_box(args); end

      private

      # A printed barline can be a filled rectangle rather than a stroke (Mac
      # Quartz prints draw them so). A filled path that is narrower than
      # BARLINE_MAX_WIDTH and at least BARLINE_MIN_HEIGHT tall is recorded as
      # one vertical segment at its centre, the same shape a stroked barline has.
      def record_filled_barline
        if @subpath && filled_beam_rectangle?(@subpath)
          record_filled_beam
        elsif @subpath && sloped_beam_rectangle?(@subpath)
          record_sloped_beam
        end
        record_filled_stem if @subpath && filled_stem_rectangle?(@subpath)
        if @subpath && filled_rectangle_barline?(@subpath)
          xs = @subpath.map(&:first)
          ys = @subpath.map(&:last)
          @barline_rects << [ (xs.min + xs.max) / 2.0, ys.min, (xs.min + xs.max) / 2.0, ys.max ]
        elsif @subpath && filled_rectangle_staff_line?(@subpath)
          xs = @subpath.map(&:first)
          ys = @subpath.map(&:last)
          @staff_rules << [ xs.min, (ys.min + ys.max) / 2.0, xs.max, (ys.min + ys.max) / 2.0 ]
        end
        @pending = nil
        @subpath = nil
      end

      def record_filled_stem
        xs = @subpath.map(&:first)
        ys = @subpath.map(&:last)
        @stem_rects << [ (xs.min + xs.max) / 2.0, ys.min, (xs.min + xs.max) / 2.0, ys.max ]
      end

      # A stem is a thin filled bar, 1.2 pt or less wide and at least 6 pt tall.
      def filled_stem_rectangle?(points)
        return false unless points.length.between?(4, 5)

        xs = points.map(&:first)
        ys = points.map(&:last)
        (xs.max - xs.min) <= 1.2 && (ys.max - ys.min) >= 6
      end

      # A sloped beam: a quad whose two ends are each about one beam thick.
      def sloped_beam_rectangle?(points)
        return false unless points.length.between?(4, 5)

        xs = points.map(&:first)
        return false unless xs.max - xs.min >= BEAM_MIN_LENGTH

        ends = [ xs.min, xs.max ].map do |edge|
          ys = points.select { |x, _y| (x - edge).abs < 0.5 }.map(&:last)
          ys.empty? ? nil : ys.max - ys.min
        end
        ends.none?(&:nil?) && ends.all? { |span| span <= BEAM_MAX_THICKNESS }
      end

      def record_sloped_beam
        xs = @subpath.map(&:first)
        left = @subpath.select { |x, _y| (x - xs.min).abs < 0.5 }.map(&:last)
        y = left.sum / left.length
        @beam_rects << [ xs.min, y, xs.max, y ]
      end

      def record_filled_beam
        xs = @subpath.map(&:first)
        y = (@subpath.map(&:last).min + @subpath.map(&:last).max) / 2.0
        @beam_rects << [ xs.min, y, xs.max, y ]
      end

      # A beam is a flat filled rectangle, 1 pt or so thick and longer than a
      # stem's width. Staff-line pieces match this too; the caller drops those
      # that sit on a staff line.
      def filled_beam_rectangle?(points)
        return false unless points.length.between?(4, 5)

        xs = points.map(&:first)
        ys = points.map(&:last)
        (ys.max - ys.min).between?(0.3, BEAM_MAX_THICKNESS) && (xs.max - xs.min) >= BEAM_MIN_LENGTH
      end

      # Only a closed four-corner path (a rectangle, with or without its
      # closing point repeated) counts: glyph outlines have curves or more corners.
      def filled_rectangle_barline?(points)
        return false unless points.length.between?(4, 5)

        xs = points.map(&:first)
        ys = points.map(&:last)
        (xs.max - xs.min) <= BARLINE_MAX_WIDTH && (ys.max - ys.min) >= BARLINE_MIN_HEIGHT
      end

      # Qt and Ghostscript prints draw a staff line as a filled rectangle a
      # tenth of a point thick. Beams are thicker, so only a hairline counts.
      def filled_rectangle_staff_line?(points)
        return false unless points.length.between?(4, 5)

        xs = points.map(&:first)
        ys = points.map(&:last)
        (ys.max - ys.min) <= STAFF_LINE_MAX_THICKNESS && (xs.max - xs.min) >= MIN_STAFF_SEGMENT_LENGTH
      end

      def record_curve_box(args)
        @subpath = nil
        points = args.each_slice(2).filter_map do |x, y|
          next unless x.is_a?(Numeric) && y.is_a?(Numeric)

          state.ctm_transform_point(x, y)
        end
        return if points.empty?

        xs = points.map(&:x)
        ys = points.map(&:y)
        @curve_boxes << {
          x: (xs.min + xs.max) / 2.0,
          y: (ys.min + ys.max) / 2.0,
          width: xs.max - xs.min,
          height: ys.max - ys.min
        }
      end

      public

      def method_missing(name, *args)
        state.public_send(name, *args) if state&.respond_to?(name)
      end

      def respond_to_missing?(_name, _include_private = false)
        true
      end
    end

    def self.recognize(data, filename: "")
      PdfCommand.within_deadline { new.recognize(data, filename: filename) }
    end

    def recognize(data, filename: "")
      validate_upload!(data)
      reader = read_pdf(data)
      raise Error, "PDF page count is outside the supported range." unless reader.page_count.between?(1, MAX_PAGES)

      pages = reader.pages.each_with_index.map do |page, page_index|
        page_data = read_page(page)
        page_data[:systems].each { |system| system[:page] = page_index }
        page_data
      end
      time_signature = pages.filter_map { |page| page[:time_signature] }.first || { numerator: 4, denominator: 4 }
      systems = pages.flat_map { |page| page[:systems] }
      # The page receiver normalizes the PDF coordinates to screen order:
      # larger y values are visually higher on the page. Musical order is
      # therefore top-to-bottom within each page.
      systems.sort_by! { |system| [ system[:page], -system[:top] ] }
      partial = pages.any? { |page| page[:systems].length < page[:staff_groups].to_i }
      return checked_fallback(data, filename, pages, systems) if systems.empty? || partial

      begin
        score = build_score(pages, systems, filename, time_signature: time_signature)
        # Staves read with a handful of notes are not tablature: refuse them,
        # as with none.
        raise Error, "No tablature notes were recognized." if systems.length > 1 && score[:notes].length < systems.length * MIN_NOTES_PER_TEXT_SYSTEM

        score
      rescue Error => e
        # Staff lines found on the text layer with no note digits on them
        # (a drawn staff with its frets as paths) are read by the other routes.
        raise unless e.message == "No tablature notes were recognized."

        checked_fallback(data, filename, pages, systems)
      end
    end

    private

    # A fallback reading with a handful of notes is an empty import, not a
    # reading of the page's tablature: it is refused with the text route's error.
    def checked_fallback(data, filename, pages, systems)
      fallback = recognize_without_text_systems(data, filename, pages)
      required = MIN_NOTES_PER_FALLBACK_SYSTEM * [ systems.length, 1 ].max
      raise Error, "No tablature notes were recognized." if fallback[:notes].length < required

      fallback
    end

    # The vector route for a page with drawn staff geometry, then the raster route.
    def recognize_without_text_systems(data, filename, pages)
      vector_page = pages.any? { |page| page[:segments].any? }
      if vector_page
        # A page can contain a selectable title or footer while the staff
        # itself is drawn as paths. Fall back whenever vector geometry is
        # present, not only when the whole page has no text layer.
        require "tef2/pdf_vector_recognizer"
        begin
          return PdfVectorRecognizer.recognize(data, filename: filename)
        rescue Error
          # Image-only PDFs can expose incidental path data (for example
          # image masks) without exposing vector staff geometry. Let the
          # raster recognizer handle those pages after this probe fails.
        end
      end
      require "tef2/pdf_raster_recognizer"
      PdfRasterRecognizer.recognize(data, filename: filename)
    end

    def build_score(pages, systems, filename, time_signature:, raster: false)
      notes = []
      rests = []
      ties = []
      measure_index = 0
      measure_signatures = []
      current_time_signature = time_signature
      timing_steps = Set.new
      # Bars with notes, and those the printed rhythm marks could not time.
      timed_bars = 0
      spacing_bars = 0
      systems.each do |system|
        system[:measure_start] = measure_index
        system[:measure_ticks] = pdf_measure_ticks(current_time_signature)
        system[:measure_ticks_by_measure] = []
        system[:measure_layouts] = []
        system[:measure_rhythm_positions] = []
        system[:bars].each_cons(2).with_index do |(left, right), measure_offset|
          PdfCommand.check_deadline!
          current_time_signature = system.fetch(:time_signature_changes, {}).fetch(measure_offset, current_time_signature)
          measure_signatures << current_time_signature
          measure_ticks = pdf_measure_ticks(current_time_signature)
          system[:measure_ticks_by_measure] << measure_ticks
          events = system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }
          event_xs = events.map { |event| event[:x] }
          rest_events = printed_rests(system, left, right)
          rest_xs = rest_events.map { |rest| rest[:x] }
          timing_xs = (event_xs + rest_xs).sort
          step = position_step(left, right, timing_xs, measure_ticks: measure_ticks)
          dotted_indices = dotted_event_indices(system, events, left, right)
          triplet_starts = triplet_event_starts(system, events, left, right)
          step = 32 if fine_dotted_grid?(dotted_indices, events) && step > 32
          step = 64 if dotted_indices.any? && step > 64
          layout = position_layout(left, right, timing_xs, measure_ticks, step)
          system[:measure_layouts] << { step: step, layout: layout }
          rhythm_positions = beamed_dotted_rhythm_positions(events, measure_ticks, step, dotted_indices)
          rhythm_positions ||= dotted_rhythm_positions(left, right, events, measure_ticks, step, dotted_indices)
          # Rests with a known duration time the bar with the notes' beams; a
          # bar of rests of unknown duration keeps the old quarter-note count.
          rests_known = rest_events.all? { |rest| rest[:beam_count] }
          timed_events = if rest_xs.any? && dotted_indices.empty? &&
                            (triplet_starts.empty? ? (events.all? { |event| event[:beam_count].nil? } || rests_known) : rests_known)
            rest_timing = rest_events.map { |rest| { x: rest[:x], notes: [], beam_count: rest[:beam_count] } }
            (events + rest_timing).sort_by { |event| event[:x] }
          else
            events
          end
          triplet_rhythm = if timed_events.equal?(events)
            triplet_rhythm_positions(events, measure_ticks, triplet_starts)
          else
            triplet_rhythm_positions(timed_events, measure_ticks, triplet_starts.map { |start| timed_events.index(events[start]) },
              known: rest_timing_ticks(timed_events))
          end
          rhythm_positions ||= triplet_rhythm
          rhythm_positions ||= if dotted_indices.empty? && triplet_starts.empty?
            # Filled beams are used only when every note of the bar has a count
            # from them, and only when they time the bar; otherwise the
            # stroke-only reading stands. A raster bar with a stem-less note
            # keeps horizontal spacing: the shared pass would read that note's
            # unknown duration as a quarter. Other bars use the shared partial
            # inference (BeamRhythm) for their unknown counts.
            filled_bar = filled_beam_used?(timed_events) && events.all? { |event| event[:beam_count] }
            unless raster && timed_events.any? { |event| event[:notes].any? && event[:beam_count].nil? }
              beam_rhythm_positions(left, right, filled_bar ? timed_events : stroke_only_events(timed_events), measure_ticks,
                full_measure: raster) ||
                (filled_bar && beam_rhythm_positions(left, right, stroke_only_events(timed_events), measure_ticks))
            end
          end
          if events.any?
            timed_bars += 1
            spacing_bars += 1 unless rhythm_positions
          end
          rhythm_positions ||= spacing_rhythm_positions(left, right, timed_events.map { |event| event[:x] }, measure_ticks, step,
            dotted_indices: dotted_indices, triplet_starts: triplet_starts)
          timing_events = timed_events
          timing_positions = rhythm_positions || timing_events.map { |event| position(event[:x], left, right, step: step,
            event_xs: timing_xs, measure_ticks: measure_ticks, layout: layout) }
          system[:measure_rhythm_positions] << timing_positions.values_at(*events.map { |event| timing_events.index(event) })
          timing_steps << step
          event_positions = events.map { |event| timing_positions.fetch(timing_events.index(event)) }
          triplet_event_indexes = triplet_starts.flat_map do |start|
            if start == events.length - 1
              [ start ]
            else
              (start..(start + 2)).to_a
            end
          end.to_set
          events.each_with_index do |event, event_index|
            position = event_positions.fetch(event_index)
            event[:notes].each do |note|
              next if note[:grace]

              grace_note = grace_note_for(events, event_index, note)
              notes << {
                measure: measure_index + measure_offset,
                position: position,
                string: note[:string],
                fret: note[:fret],
                dead: note[:dead],
                ghost: note[:ghost],
                tuplet: triplet_event_indexes.include?(event_index),
                grace_note_fret: grace_note&.fetch(:fret, nil),
                grace_note_technique: grace_note&.fetch(:grace_technique, nil),
                raster_slide: note[:raster_slide],
                raster_pull_off: note[:raster_pull_off],
                uncertain: note[:uncertain] || nil
              }
              if grace_note
                notes.last[:grace_note_fret] = grace_note[:fret]
                notes.last[:grace_note_technique] = grace_note[:grace_technique]
              else
                notes.last.delete(:grace_note_fret)
                notes.last.delete(:grace_note_technique)
              end
            end
          end
          ties.concat(ties_for_measure(system, measure_index + measure_offset, events, event_positions, left, right))
          rest_xs.each do |x|
            rest_index = timing_events.index { |event| (event[:x] - x).abs < 0.1 }
            rest_position = if rest_index
              timing_positions.fetch(rest_index)
            else
              position(x, left, right, step: step, event_xs: timing_xs, measure_ticks: measure_ticks, layout: layout)
            end
            rests << { measure: measure_index + measure_offset, position: rest_position }
          end
          triplet_rest_positions(events, event_positions, measure_ticks, triplet_starts).each do |position|
            rests << { measure: measure_index + measure_offset, position: position, tuplet: true }
          end
          silent_positions(system, left, right, events, event_positions, step, measure_ticks).each do |position|
            rests << { measure: measure_index + measure_offset, position: position }
          end
        end
        measure_index += [ system[:bars].length - 1, 0 ].max
      end

      raise Error, "No tablature notes were recognized." if notes.empty?

      header_data = header(pages.first[:texts])
      if header_data[:tuning].empty?
        header_data = header_data.merge(tuning: systems.filter_map { |system| staff_tuning_label(system) }.first.to_s)
      end
      metadata = metadata(pages, systems)
      timing_name = timing_steps.any? { |step| step <= 64 } ? "sixteenth-note" : "eighth-note"
      # Bars timed by their stems, beams, dots, triplets or rests need no
      # warning; only the bars placed by horizontal spacing are named.
      spacing_warning = if spacing_bars.positive?
        "#{raster ? "Raster PDF" : "PDF"} note timing is inferred from horizontal layout in #{spacing_bars} of #{timed_bars} bars " \
          "and rounded to the nearest #{timing_name} position."
      end
      warnings = if raster
        [ "Raster PDF digits and staff geometry were recovered from a page image; verify the frets before publishing.", spacing_warning ]
      else
        [ spacing_warning, "PDF recognition cannot guarantee hidden TEF duration, voice, repeat, or source metadata fidelity." ]
      end.compact
      warnings << "The PDF tuning label was not recognized; review the imported tuning." if header_data[:tuning].empty?
      skipped_staves = pages.sum { |page| page[:six_line_staves].to_i }
      if skipped_staves.positive?
        warnings << "#{skipped_staves} six-string staff#{skipped_staves == 1 ? " was" : "s were"} printed beside the five-string tablature and not imported."
      end
      unclear = notes.select { |note| note[:uncertain] }
      unless unclear.empty?
        measures = unclear.map { |note| note[:measure] + 1 }.uniq.sort
        listed = measures.first(12).join(", ") + (measures.length > 12 ? ", …" : "")
        warnings << "#{unclear.length} scanned fret#{unclear.length == 1 ? " was" : "s were"} hard to read (measure#{measures.length == 1 ? "" : "s"} #{listed}); they are shown in red until you edit or confirm them."
      end
      warnings << "No section labels were confidently associated with tablature measures." if metadata[:sections].empty?
      warnings << "No chord names were confidently associated with tablature measures." if metadata[:chords].empty?
      warnings << "No standalone lyric page was recognized." unless metadata[:lyrics]
      warnings << "No printed technique labels were confidently associated with notes." if metadata[:techniques].empty?
      warnings << "No printed fingering annotations were confidently associated with notes." if metadata[:fingerings].empty?
      warnings << "No printed tempo was found as selectable PDF text; review the imported tempo." unless metadata[:tempo]
      warnings << "PDF chord names are preserved without chord voicings or diagrams." if metadata[:chord_diagrams].empty? && !metadata[:chords].empty?

      skipped_techniques = metadata[:techniques].count do |technique|
        %w[hammer-on pull-off].include?(technique[:type]) && !technique_pair_valid?(technique, notes)
      end
      if skipped_techniques.positive?
        warnings << "#{skipped_techniques} PDF legato mark(s) were not attached because the nearby frets did not confirm its direction."
      end

      {
        title: header_data[:title].empty? ? filename_without_extension(filename) : header_data[:title],
        subtitle: header_data[:subtitle],
        arranger: header_data[:arranger],
        tuning_label: header_data[:tuning],
        measures: measure_index,
        time_signature: time_signature,
        notes: notes,
        tempo: metadata[:tempo],
        sections: metadata[:sections],
        chords: metadata[:chords],
        rests: rests,
        measure_signatures: measure_signatures,
        chord_diagrams: metadata[:chord_diagrams],
        endings: metadata[:endings],
        repeats: metadata[:repeats],
        lyrics: metadata[:lyrics],
        techniques: slide_ins_on_notes(metadata[:techniques], notes),
        fingerings: metadata[:fingerings],
        ties: ties,
        warnings: warnings
      }
    end

    def grace_note_for(events, event_index, note)
      current_event = events[event_index]
      (event_index - 1).downto(0) do |candidate_index|
        candidate_event = events[candidate_index]
        next unless (current_event[:x] - candidate_event[:x]).abs <= 24

        grace = candidate_event[:notes].find { |candidate| candidate[:grace] && candidate[:string] == note[:string] }
        return grace if grace
      end

      # Some scans place a compact slide-in after the final ordinary note.
      # Only use the forward form when there is no nearby ordinary event that
      # the grace glyph can belong to; otherwise the normal backward lookup
      # above should attach it to that following destination.
      ((event_index + 1)...events.length).each do |candidate_index|
        candidate_event = events[candidate_index]
        # Both recognizers assemble events in ascending x order.
        next if candidate_event[:x] - current_event[:x] > 24

        grace = candidate_event[:notes].find { |candidate| candidate[:grace] && candidate[:string] == note[:string] }
        next unless grace
        next if events[(candidate_index + 1)..].to_a.any? { |following_event| following_event[:notes].any? { |candidate| !candidate[:grace] } }

        return grace
      end
      nil
    end

    def validate_upload!(data)
      raise Error, "PDF upload is not binary data." unless data.is_a?(String)
      raise Error, "PDF upload is empty or too large." unless data.bytesize.between?(1, MAX_PDF_SIZE)
      raise Error, "This file is not a PDF." unless data.start_with?("%PDF-")
    end

    def read_pdf(data)
      PDF::Reader.new(StringIO.new(data))
    rescue StandardError => e
      raise Error, "This PDF could not be read safely.", cause: e
    end

    def read_page(page)
      receiver = PageReceiver.new
      page.walk(receiver)
      texts = receiver.runs(merge: true).filter_map do |run|
        value = run.text.to_s.gsub("\n", "").strip
        next if value.empty?

        x = run.x.to_f
        y = run.y.to_f
        next unless x.between?(5, page.width - 5) && y.between?(10, page.height - 10)

        { x: x, y: y, text: value, size: run_font_size(run) }
      end
      # A page with no selectable text carries no tablature. Vector-drawing-only
      # PDFs can contain tens of thousands of paths that make staff detection
      # prohibitively slow, so skip it for such pages entirely.
      return { texts: texts, systems: [], staff_groups: 0, time_signature: nil, segments: receiver.segments, curve_boxes: receiver.curve_boxes } if texts.empty?

      receiver.flat_symbols.each do |symbol|
        texts.each do |item|
          next unless (item[:y] - symbol[:y]).abs <= 4
          next unless item[:x] <= symbol[:x] && symbol[:x] - item[:x] <= 32
          next unless item[:text].match?(/\A[A-Ga-g]\s+(?:Maj|Min|maj|min|m|M|dim|aug|sus\d*)\z/)

          match = item[:text].match(/\A([A-Ga-g])\s+(.*)\z/)
          item[:text] = "#{match[1]}#{symbol[:sharp] ? "#" : "!"} #{match[2]}"
          break
        end
      end
      note_texts = receiver.runs(merge: false).filter_map do |run|
        value = run.text.to_s.gsub("\n", "").strip
        next if value.empty?

        x = run.x.to_f
        y = run.y.to_f
        next unless x.between?(5, page.width - 5) && y.between?(10, page.height - 10)

        { x: x, y: y, text: value, size: run_font_size(run) }
      end
      frame_right, frame_top = segment_frame(page)
      inside_frame = lambda do |x1, y1, x2, y2|
        [ x1, x2 ].min >= 5 && [ x1, x2 ].max <= frame_right && [ y1, y2 ].min >= 10 && [ y1, y2 ].max <= frame_top
      end
      segments = receiver.segments.select { |segment| inside_frame.call(*segment) }
      staff_rules = receiver.respond_to?(:staff_rules) ? receiver.staff_rules.select { |rule| inside_frame.call(*rule) } : []
      barline_rects = receiver.respond_to?(:barline_rects) ? receiver.barline_rects.select { |barline| inside_frame.call(*barline) } : []
      beam_rects = receiver.respond_to?(:beam_rects) ? receiver.beam_rects.select { |beam| inside_frame.call(*beam) } : []
      stem_rects = receiver.respond_to?(:stem_rects) ? receiver.stem_rects.select { |stem| inside_frame.call(*stem) } : []
      curve_boxes = receiver.curve_boxes
      page_systems = systems(note_texts, segments, curve_boxes, texts, staff_rules, barline_rects, beam_rects, stem_rects: stem_rects)
      guitar_pro = receiver.respond_to?(:guitar_pro_print?) && receiver.guitar_pro_print?
      markers = if guitar_pro
        receiver.plain_time_signature_markers
      else
        receiver.respond_to?(:time_signature_markers) ? receiver.time_signature_markers : []
      end
      # Guitar Pro's plain stacked digits give changes in later systems too.
      markers += receiver.plain_time_signature_markers if !guitar_pro && receiver.respond_to?(:plain_time_signature_markers)
      detected_time_signature = receiver.respond_to?(:time_signature) ? receiver.time_signature : nil
      # A printed music-font signature gives both numbers, so the durations do not decide it.
      printed_signature = receiver.respond_to?(:smufl_time_signature_markers) ? receiver.smufl_time_signature_markers.first : nil
      printed_signature ||= receiver.plain_time_signature_markers.first if receiver.respond_to?(:plain_time_signature_markers)
      # A TablEdit signature whose two numbers decode to 4/4 (or 6/8) is printed too.
      tef_markers = guitar_pro || !receiver.respond_to?(:time_signature_markers) ? [] : receiver.time_signature_markers
      tef_signature = tef_markers.find do |marker|
        marker[:numerator] && marker[:denominator] == 4 || marker[:numerator] == 6 && marker[:denominator] == 8
      end
      printed_signature ||= tef_signature&.slice(:numerator, :denominator)
      detected_time_signature = if printed_signature
        printed_signature.slice(:numerator, :denominator)
      else
        derive_time_signature_from_durations(detected_time_signature, page_systems)
      end
      assign_time_signature_markers(page_systems, markers, time_signature: detected_time_signature)
      staff_segments = segments + staff_rules
      { texts: texts, systems: page_systems, staff_groups: staff_group_count(staff_segments, texts),
        six_line_staves: six_line_staff_count(pieced_staff_lines(staff_segments, texts)),
        time_signature: detected_time_signature, segments: segments, curve_boxes: curve_boxes }
    rescue Error
      raise
    rescue StandardError => e
      raise Error, "A PDF page could not be read safely.", cause: e
    end

    # Staff geometry is kept inside the page's own crop box (or media box).
    # The old fixed 607 x 782 frame cut the lower and right staves of a macOS
    # Quartz print (901 x 1275), so its lines never lined up into systems.
    def segment_frame(page)
      box = page.rectangles[:CropBox]
      [ box.width - 5, box.height - 10 ]
    end

    # Compact slide notation "4/5" prints the target fret after a slash on the
    # same string. The target is not a note of its own: it is the slide's end.
    def slide_pairs(texts)
      ordered = texts.sort_by { |item| [ item[:y], item[:x] ] }
      ordered.each_cons(3).filter_map do |before, slash, target|
        next unless single_digit_fret?(before) && slash[:text].strip.match?(%r{\A[/\\]\z}) && target[:text].match?(/\A\d{1,2}\z/)
        next unless [ before, slash, target ].map { |item| item[:y] }.max - [ before, slash, target ].map { |item| item[:y] }.min <= 1.5

        gap = target[:x] - before[:x]
        [ before, target, slash[:text].strip ] if gap.between?(0, 12) && slash[:x] > before[:x] && slash[:x] < target[:x]
      end
    end

    # A slide-in mark sits at the slot of its printed pair, and the rhythm pass
    # can place the arrival note a step later. The arrival is the first note
    # on that string at or after the mark, within one eighth, so the mark moves
    # to that note; a mark with no such note is kept where it was printed.
    def slide_ins_on_notes(techniques, notes)
      techniques.map do |technique|
        next technique unless technique[:type] == "slide-in"
        next technique if notes.any? do |note|
          note[:measure] == technique[:measure] && note[:string] == technique[:string] && note[:position] == technique[:position]
        end

        arrival = notes.select do |note|
          note[:measure] == technique[:measure] && note[:string] == technique[:string] &&
            note[:position].between?(technique[:position], technique[:position] + BeamRhythm::QUARTER_TICKS / 2)
        end.min_by { |note| note[:position] }
        arrival ? technique.merge(position: arrival[:position]) : technique
      end
    end

    def merge_multi_digit_frets(texts)
      result = []
      index = 0
      ordered = texts.sort_by { |item| [ item[:y], item[:x] ] }
      while index < ordered.length
        current = ordered[index]
        following = ordered[index + 1]
        if single_digit_fret?(current) && following && single_digit_fret?(following) &&
            (current[:y] - following[:y]).abs <= 1.5 && following[:x] > current[:x] &&
            following[:x] - current[:x] <= MAX_MULTI_DIGIT_FRET_GAP
          result << current.merge(text: current[:text] + following[:text], end_x: following[:x])
          index += 2
        else
          result << current
          index += 1
        end
      end
      result
    end

    # Ticks of each timed rest that has a known duration, by timed index.
    def rest_timing_ticks(timed_events)
      timed_events.each_with_index.filter_map do |event, index|
        next if event[:notes].any? || event[:beam_count].nil?

        [ index, QUARTER_TICKS / (2**event[:beam_count]) ]
      end.to_h
    end

    def printed_rest_xs(system, left, right)
      printed_rests(system, left, right).map { |rest| rest[:x] }
    end

    # Printed rests in a bar with each duration's power-of-two beam count
    # (nil when the glyph does not give the duration).
    def printed_rests(system, left, right)
      glyph_rests = system.fetch(:gp_rests, []).select { |rest| rest[:x].between?(left + 4, right - 2) }.map(&:dup)
      text_rests = system.fetch(:texts, []).filter_map do |item|
        glyph = item[:text].to_s
        next unless PDF_REST_GLYPHS.include?(glyph) || SMUFL_REST_BEAM_COUNTS.key?(glyph)
        next unless item[:x].between?(left + 4, right - 2)
        next unless item[:y].between?(system[:top] - 5, system[:bottom] + 5)

        { x: item[:x], beam_count: SMUFL_REST_BEAM_COUNTS[glyph] }
      end
      (glyph_rests + text_rests).uniq { |rest| rest[:x] }
    end

    def single_digit_fret?(item)
      item[:text].match?(/\A\d\z/)
    end

    def systems(texts, segments, curve_boxes = [], run_texts = texts, staff_rules = [], barline_rects = [], beam_rects = [], stem_rects: [])
      staff_segments = segments + staff_rules
      primary = staff_systems(texts, segments, curve_boxes, whole_staff_lines(staff_segments), STAFF_LINE_LENGTH,
        texts, barline_rects, beam_rects)
      # A second pass joins staff-line pieces across short gaps, finding a
      # narrow closing system (one measure, its line broken by a digit) that
      # the first pass cannot see. It only adds systems.
      extra = staff_systems(texts, segments, curve_boxes, pieced_staff_lines(staff_segments, run_texts), MIN_SYSTEM_LINE_LENGTH,
        run_texts, barline_rects)
      extra.reject! { |system| primary.any? { |other| system[:top] <= other[:bottom] + 2 && system[:bottom] >= other[:top] - 2 } }
      combined = (primary + extra).sort_by { |system| system[:top] }
      kept = combined.reject { |system| notation_staff_system?(system, combined) }
      notation = combined - kept
      kept.each { |system| read_notation_rhythm(system, notation, segments + stem_rects, curve_boxes, beam_rects, texts) }
      kept.each { |system| read_rhythm_on_bottom_side(system, segments, beam_rects) }
      kept
    end

    # A Guitar Pro print pairs a notation staff with the tablature staff below
    # it. Its rhythm is drawn on the notation staff: stems, beams and flags as
    # strokes or fills, and rests and noteheads as glyphs. Each tab event
    # takes the notation count at its x. A bar takes the counts only when every
    # note has one and its notes and rests fill a 3/4 or 4/4 bar exactly.
    def read_notation_rhythm(system, notation, segments, curve_boxes, beam_rects, texts = [])
      partner = notation.select do |staff|
        staff[:top] >= system[:bottom] - 2 && staff[:top] - system[:bottom] <= NOTATION_PARTNER_GAP &&
          staff[:bars].to_a.any? && system[:bars].to_a.any?
      end.min_by { |staff| staff[:top] - system[:bottom] }
      return unless partner

      system[:notation] = partner
      # The tablature's own lines lie in the notation's beam windows; they are not beams.
      tab_ys = (0..4).map { |line| system[:bottom] - (system[:bottom] - system[:top]) * line / 4.0 }
      segments = segments.reject do |x1, y1, x2, y2|
        (y1 - y2).abs < 0.8 && tab_ys.any? { |tab_y| (y1 - tab_y).abs <= 0.6 }
      end
      staff_ys = (0..4).map { |line| partner[:top] - (partner[:top] - partner[:bottom]) * line / 4.0 }
      filled = beam_rects.reject { |_x1, y, _x2, _y2| staff_ys.any? { |staff_y| (y - staff_y).abs <= 0.6 } }
      below_stems = notation_stem_marks(segments, partner[:top], partner[:bottom], above: false)
      above_stems = notation_stem_marks(segments, partner[:top], partner[:bottom], above: true)
      # Guitar Pro glyphs in the notation band: Q (size 20) is an eighth rest,
      # P (size 20) a quarter rest, R (size 20) a sixteenth rest, and L (size 19)
      # a flag on a stem.
      band = ->(item) { item[:y].between?(partner[:top] - 6, partner[:bottom] + 6) }
      system[:gp_rests] = texts.select { |item| band.call(item) && item[:size].to_f.between?(19.5, 20.5) && %w[Q P R].include?(item[:text]) }
                               .map { |item| { x: item[:x], beam_count: { "Q" => 1, "P" => 0, "R" => 2 }[item[:text]] } }
      flags = texts.select { |item| band.call(item) && item[:size].to_f.between?(18.5, 19.5) && item[:text] == "L" }.map { |item| item[:x] }
      # Hollow noteheads: A (size 23) is a half, = (size 23) a whole.
      hollow = texts.select { |item| band.call(item) && item[:size].to_f.between?(22.5, 23.5) && %w[A =].include?(item[:text]) }
                    .map { |item| { x: item[:x], beam_count: item[:text] == "A" ? -1 : -2 } }
      counts = system[:events].to_h do |event|
        count = beam_count_for_event(event[:x], segments, partner[:top]) ||
                beam_count_for_event(event[:x], segments, partner[:bottom] + ABOVE_STAFF_TOP_OFFSET) ||
                filled_or_nil(event[:x], filled, partner[:top]) ||
                filled_or_nil(event[:x], filled, partner[:bottom] + ABOVE_STAFF_TOP_OFFSET) ||
                stem_beam_count(event[:x], below_stems, curve_boxes) ||
                stem_beam_count(event[:x], above_stems, curve_boxes)
        # A flag on a stem with no beam: one flag is one level, two flags two.
        flag_count = flags.count { |x| (x - event[:x]).abs <= 4 }
        count = [ flag_count, 2 ].min if count == 0 && flag_count.positive?
        head = hollow.find { |item| (item[:x] - event[:x]).abs <= 4 }
        count = head[:beam_count] if head
        [ event.object_id, count ]
      end
      system[:bars].each_cons(2) do |left, right|
        bar_events = system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }
        next if bar_events.empty? || bar_events.any? { |event| counts[event.object_id].nil? }

        bar_rests = system[:gp_rests].select { |rest| left + 4 <= rest[:x] && rest[:x] < right - 2 }
        filled_ticks = (bar_events.map { |event| counts[event.object_id] } + bar_rests.map { |rest| rest[:beam_count] })
                       .sum { |count| QUARTER_TICKS_FOR_NOTATION / (2**count) }
        next unless [ 768, 1024 ].include?(filled_ticks)

        bar_events.each do |event|
          event[:beam_count] = counts[event.object_id]
          event[:stroke_beam_count] = counts[event.object_id]
        end
      end
    end

    # Some TablEdit layouts draw the stems inside the tablature, from each digit
    # up to the staff's highest line, with the beams lying on that line. Such a
    # system's events take their count from those stems and beams, only where
    # the staff gives no count of its own. A bar takes the counts only when every
    # note has one and the notes fill a 3/4 or 4/4 bar exactly.
    def read_rhythm_on_bottom_side(system, segments, beam_rects)
      return unless system[:events].any?

      top = system[:top]
      bottom = system[:bottom]
      stems = segments.filter_map do |x1, y1, x2, y2|
        next unless (x1 - x2).abs <= 0.8

        low, high = [ y1, y2 ].minmax
        next unless (high - low) >= 4 && (high - bottom).abs <= 1.2 && low >= top - 1 && low <= bottom - 4

        (x1 + x2) / 2.0
      end
      return if stems.empty?

      beams = segments.filter_map do |x1, y1, x2, y2|
        next unless (y1 - y2).abs < 0.8 && (x1 - x2).abs.between?(6, 30)

        [ [ x1, x2 ].min, [ x1, x2 ].max, (y1 + y2) / 2.0 ]
      end
      beams += beam_rects.filter_map do |x1, y1, x2, _y2|
        [ x1, x2, y1 ] if (x2 - x1).between?(6, 30)
      end
      beams = beams.select { |_x1, _x2, y| (y - bottom).abs <= 1.6 }
      counts = system[:events].to_h do |event|
        stem = stems.select { |x| (x - event[:x]).abs <= 6 }.min_by { |x| (x - event[:x]).abs }
        count = if stem.nil?
          nil
        else
          levels = beams.select { |x1, x2, _y| x1 - 0.5 <= stem && stem <= x2 + 0.5 }.map(&:last)
          [ levels.sort.chunk_while { |a, b| b - a <= 1.5 }.count, 2 ].min
        end
        [ event.object_id, count ]
      end
      system[:bars].each_cons(2) do |left, right|
        bar_events = system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }
        next if bar_events.empty? || bar_events.any? { |event| counts[event.object_id].nil? }
        next if bar_events.any? { |event| !event[:beam_count].nil? }

        filled_ticks = bar_events.sum { |event| QUARTER_TICKS_FOR_NOTATION / (2**counts[event.object_id]) }
        next unless [ 768, 1024 ].include?(filled_ticks)

        bar_events.each do |event|
          event[:beam_count] = counts[event.object_id]
          event[:stroke_beam_count] = counts[event.object_id]
        end
      end
    end

    def filled_or_nil(x, bars, top)
      return if bars.empty?

      filled_beam_count(x, bars, top)
    end

    # Notation stems: below the staff (far end :low is the lower end), or above it
    # (far end is the upper end).
    def notation_stem_marks(segments, top, bottom, above:)
      segments.filter_map do |x1, y1, x2, y2|
        next unless (x1 - x2).abs <= 0.8

        low, high = [ y1, y2 ].minmax
        if above
          next unless low.between?(top - 6, bottom + 1) && high.between?(bottom + 6, bottom + 35)

          { x: (x1 + x2) / 2.0, low: high, half: false }
        else
          next unless low.between?(top - 30, top - 6) && high >= top - 1

          { x: (x1 + x2) / 2.0, low: low, half: false }
        end
      end
    end

    # A printed notation staff sits over or under the tablature with tighter
    # line spacing (about 4.5 pt against 6.75 pt). Its bars would be counted as
    # measures a second time, so on a page that has a tablature staff it is
    # dropped. A small tablature (about 21 pt) is not short enough to match.
    def notation_staff_system?(system, combined)
      short_staff?(system[:bottom] - system[:top], combined.map { |other| other[:bottom] - other[:top] })
    end

    def short_staff?(height, page_heights)
      height < NOTATION_MAX_STAFF_HEIGHT && page_heights.any? { |other| other >= TABLATURE_MIN_STAFF_HEIGHT }
    end

    # Horizontal segments at least STAFF_LINE_LENGTH long, joined per height.
    def whole_staff_lines(segments)
      lines = []
      segments.filter_map do |x1, y1, x2, y2|
        next unless (y1 - y2).abs < 0.8 && (x2 - x1).abs >= STAFF_LINE_LENGTH

        [ (y1 + y2) / 2.0, [ x1, x2 ].min, [ x1, x2 ].max ]
      end.sort_by(&:first).each do |y, start, finish|
        if lines.empty? || (y - lines.last[0]).abs > 0.8
          lines << [ y, start, finish ]
        else
          lines.last[1] = [ lines.last[1], start ].min
          lines.last[2] = [ lines.last[2], finish ].max
        end
      end
      lines
    end

    # Pieces of one staff line (split by the digits on it) are joined across
    # short gaps only, so neighbouring chord-diagram grids at the same height
    # do not join into a staff. Each height keeps its longest run.
    def pieced_staff_lines(segments, texts = [])
      horizontal = segments.filter_map do |x1, y1, x2, y2|
        next unless (y1 - y2).abs < 0.8 && (x2 - x1).abs >= MIN_STAFF_PIECE_LENGTH

        [ (y1 + y2) / 2.0, [ x1, x2 ].min, [ x1, x2 ].max ]
      end

      rows = []
      horizontal.sort_by(&:first).each do |segment|
        if rows.empty? || (segment[0] - rows.last.last[0]).abs > 0.8
          rows << [ segment ]
        else
          rows.last << segment
        end
      end
      rows.map do |row|
        runs = []
        row.sort_by { |_y, start, _finish| start }.each do |y, start, finish|
          if runs.any? && (start - runs.last[2] <= MAX_STAFF_LINE_GAP || text_covers_gap?(texts, y, runs.last[2], start))
            runs.last[2] = [ runs.last[2], finish ].max
          else
            runs << [ y, start, finish ]
          end
        end
        runs.max_by { |_y, start, finish| finish - start }
      end.select { |_y, start, finish| finish - start >= MIN_SYSTEM_LINE_LENGTH }
    end

    # A wider gap in a staff line is printed text (a bracketed fret such as
    # <12>, or a chord label), not a missing line, when a text glyph sits on
    # that line and spans the gap. Text is judged by its width estimated
    # from its length, as the technique labels are elsewhere.
    def text_covers_gap?(texts, y, from, to)
      texts.any? do |item|
        (item[:y] - y).between?(-10, 1) && item[:x] - 3 <= from &&
          item[:x] + item[:text].length * 6.0 + 3 >= to
      end
    end

    # Five-line staves on a page, counted the way staff_systems groups them
    # (before any barline check). A page whose staves outnumber its systems
    # is partly read, so its systems are not trusted.
    def staff_group_count(segments, texts)
      lines = pieced_staff_lines(segments, texts)
      heights = five_line_staff_heights(lines, six_line_skipping?(lines))
      heights.count { |height| !short_staff?(height, heights) }
    end

    # Heights of the five-line staves in a line list. Six-line staves are passed
    # over only when skip_six is set (see six_line_skipping?).
    def five_line_staff_heights(lines, skip_six)
      heights = []
      cursor = 0
      while cursor + 4 < lines.length
        if skip_six && six_line_staff?(lines, cursor)
          cursor += 6
          next
        end

        candidate = lines[cursor, 5]
        spacing = candidate.each_cons(2).map { |first, second| second[0] - first[0] }
        starts = candidate.map { |line| line[1] }
        finishes = candidate.map { |line| line[2] }
        even = spacing.max - spacing.min <= 1.5
        aligned = starts.max - starts.min <= MAX_SYSTEM_EDGE_VARIANCE && finishes.max - finishes.min <= MAX_SYSTEM_EDGE_VARIANCE
        if even && aligned && finishes.min - starts.max >= MIN_SYSTEM_LINE_LENGTH
          heights << candidate.last[0] - candidate.first[0]
          cursor += 5
        else
          cursor += 1
        end
      end
      heights
    end

    # A six-string staff (a guitar or steel tab printed beside the banjo) has six
    # evenly spaced lines. Its first five would read as a banjo staff, so the
    # whole staff is passed over and the five-line staff is the one imported.
    # A page with no five-line staff keeps its six-line staves as before.
    def six_line_skipping?(lines)
      five_line_staff_heights(lines, true).any?
    end

    # A six-string staff: six evenly spaced, aligned lines.
    def six_line_staff?(lines, cursor)
      candidate = lines[cursor, 6]
      return false unless candidate&.length == 6

      spacing = candidate.each_cons(2).map { |first, second| second[0] - first[0] }
      starts = candidate.map { |line| line[1] }
      finishes = candidate.map { |line| line[2] }
      spacing.max - spacing.min <= 1.5 && starts.max - starts.min <= MAX_SYSTEM_EDGE_VARIANCE &&
        finishes.max - finishes.min <= MAX_SYSTEM_EDGE_VARIANCE
    end

    # Six-line staves skipped on a page, for the import warning.
    def six_line_staff_count(lines)
      return 0 unless six_line_skipping?(lines)

      count = 0
      cursor = 0
      while cursor + 5 < lines.length
        if six_line_staff?(lines, cursor)
          count += 1
          cursor += 6
        else
          cursor += 1
        end
      end
      count
    end

    def run_font_size(run)
      run.respond_to?(:font_size) ? run.font_size.to_f : 0.0
    end

    # The fret size is the most common size of the page's one- and two-digit
    # runs. Measure numbers are smaller, so they never hide a barline.
    def fret_font_size(texts)
      sizes = texts.filter_map do |item|
        item[:size].round(1) if item[:text].match?(/\A\d{1,2}\z/) && item[:size].to_f.positive?
      end
      sizes.tally.max_by(&:last)&.first
    end

    def small_run?(item, fret_size)
      fret_size && item[:size].to_f.positive? && item[:size] < fret_size * MEASURE_NUMBER_SIZE_RATIO
    end

    def staff_systems(texts, segments, curve_boxes, lines, minimum_length, run_texts = texts, barline_rects = [], beam_rects = [])
      result = []
      skip_six = six_line_skipping?(lines)
      fret_size = fret_font_size(run_texts)
      cursor = 0
      while cursor + 4 < lines.length
        if skip_six && six_line_staff?(lines, cursor)
          cursor += 6
          next
        end

        candidate = lines[cursor, 5]
        spacing = candidate.each_cons(2).map { |first, second| second[0] - first[0] }
        if spacing.max - spacing.min > 1.5
          cursor += 1
          next
        end

        edge_starts = candidate.map { |line| line[1] }
        edge_finishes = candidate.map { |line| line[2] }
        if edge_starts.max - edge_starts.min > MAX_SYSTEM_EDGE_VARIANCE ||
            edge_finishes.max - edge_finishes.min > MAX_SYSTEM_EDGE_VARIANCE
          cursor += 1
          next
        end

        start = candidate.map { |line| line[1] }.max
        finish = candidate.map { |line| line[2] }.min
        if finish - start < minimum_length
          cursor += 1
          next
        end

        top = candidate.first[0]
        bottom = candidate.last[0]
        # A filled barline (a Quartz rectangle) can stop a little short of the
        # staff's outer lines; the tolerance scales with the line spacing.
        spacing = (bottom - top) / 4.0
        collect_bars = lambda do |source, tolerance = 1|
          source.filter_map do |x1, y1, x2, y2|
            next unless (x1 - x2).abs < 0.8 && [ y1, y2 ].min <= top + tolerance && [ y1, y2 ].max >= bottom - tolerance

            x = (x1 + x2) / 2.0
            next if !x.between?(start - 2, start + 6) && run_texts.any? do |item|
              item[:text].match?(/\A(?:\(?\d{1,2}\)?\.?|X)\z/i) && !small_run?(item, fret_size) &&
                item[:x].between?(x - 3.5, x + 3.5) && item[:y].between?(top - 5, bottom + 5)
            end
            x if x.between?(start - 2, finish + 2)
          end
        end
        # A filled rectangle beside a stroke is the same barline; a repeat
        # pair at the system edge is still two real bars.
        stroke_bars = collect_bars.call(segments)
        rect_bars = unmatched_barline_rects(collect_bars.call(barline_rects, [ 1, spacing * 0.15 ].max), stroke_bars)
        raw_bars = (stroke_bars + rect_bars).sort
        repeat_barlines = repeat_barlines(raw_bars, curve_boxes, top, bottom, start, finish)
        # A printed barline can be two (TablEdit) or three (thick-thin
        # double) very close vertical strokes. Treat the whole cluster as one
        # boundary or it becomes a phantom measure and shifts every following
        # note. Chain the merge against the previous raw stroke, not the kept
        # representative, so a 3-stroke cluster fully collapses. A repeat's
        # double bar (Guitar Pro prints) sits 6-9 pt apart, and the 8 pt
        # stub between its strokes is no measure: no measure is that narrow.
        bars = chained_unique_sorted(raw_bars, BARLINE_CLUSTER_GAP)
        bars = without_closing_double_bar_strokes(bars)
        # The clef and time signature come before a forward repeat sign: the
        # stretch from the staff's left edge to that sign is no measure when no
        # fret digit is printed in it.
        if bars.length >= 3 && repeat_barlines(raw_bars, curve_boxes, top, bottom, start, finish).any? do |repeat|
          repeat[:direction] == "forward" && (repeat[:boundary] - bars[1]).abs < 3
        end && texts.none? { |item| item[:x].between?(bars[0] + 2, bars[1] - 2) && item[:y].between?(top - 5, bottom + 5) && item[:text].match?(/\A\(?\d{1,2}\)?\z/) && item[:size].to_f <= fret_size.to_f * 1.2 }
          bars = bars.drop(1)
        end
        if bars.length < 2
          cursor += 5
          next
        end

        row_positions = 5.times.map { |index| bottom - index * (bottom - top) / 4.0 }
        note_candidates = texts.select do |item|
          item[:x].between?(start + 10, finish - 2) && item[:y].between?(top - 5, bottom + 5)
        end
        # A slide "4/5" is one note: the arrival fret 5 sits in the slot of 4.
        slides = slide_pairs(texts).select { |before, _target, _slash| before[:x].between?(start + 10, finish - 2) }
        slide_from = slides.map(&:first)
        arrivals = slides.to_h { |before, target| [ target.object_id, before[:x] ] }
        note_candidates = note_candidates.reject { |item| slide_from.any? { |from| from.equal?(item) } }
          .map { |item| arrivals.key?(item.object_id) ? item.merge(x: arrivals[item.object_id]) : item }
        note_text = merge_multi_digit_frets(note_candidates).filter_map do |item|
          # The digit's centre is its baseline plus 3.6pt. Pick the string by
          # that centre: a producer that prints the digit above its line
          # (Quartz) would otherwise be read one string too high.
          centre = item[:y] + 3.6
          nearest = (0...5).min_by { |index| (centre - row_positions[index]).abs }
          next unless (centre - row_positions[nearest]).abs <= 5.5

          if item[:text].match?(/\A\(?\d{1,2}\)?\z/)
            { x: item[:x], y: item[:y], string: nearest, fret: item[:text].delete("()").to_i, dead: false,
              ghost: parenthesized_note?(item, texts), dotted: duration_dot?(item, note_candidates) }
          elsif item[:text].upcase == "X"
            { x: item[:x], y: item[:y], string: nearest, fret: 0, dead: true, ghost: false }
          end
        end

        events = []
        note_text.sort_by { |item| item[:x] }.each do |note|
          event = events.find { |candidate_event| (candidate_event[:x] - note[:x]).abs < 3 }
          if event
            event[:notes] << note
          else
            events << { x: note[:x], notes: [ note ] }
          end
        end
        # Stroked beams are read as before. A filled beam (a flat bar per
        # level) counts only where no stroke does, and never from a bar on a
        # staff line.
        staff_ys = (0..4).map { |line| top - (top - bottom) * line / 4.0 }
        filled_beams = beam_rects.reject { |_x1, y, _x2, _y2| staff_ys.any? { |staff_y| (y - staff_y).abs <= 0.6 } }
        stems = stem_marks(segments, top)
        # The staff lines of the other systems lie in this staff's beam window
        # (a neighbour's bottom line reads as a beam); they are not beams.
        other_ys = lines.map(&:first).reject { |y| y.between?(top - 0.6, bottom + 0.6) }
        # Only a staff whose stems run up to its bottom line (TablEdit's layout
        # with the rhythm inside the tablature) takes this exclusion.
        bottom_side = segments.any? do |x1, y1, x2, y2|
          (x1 - x2).abs <= 0.8 && [ y1, y2 ].max.between?(bottom - 1.2, bottom + 1.2) && [ y1, y2 ].min >= top - 1 &&
            [ y1, y2 ].min <= bottom - 4
        end
        # A staff whose stems hang below it (the usual layout) keeps every segment.
        bottom_stem_xs = segments.filter_map do |x1, y1, x2, y2|
          next unless (x1 - x2).abs <= 0.8 && [ y1, y2 ].max.between?(bottom - 1.2, bottom + 1.2) &&
            [ y1, y2 ].min >= top - 1 && [ y1, y2 ].min <= bottom - 4

          (x1 + x2) / 2.0
        end
        # The rule applies where nearly every event has a stem on the bottom side.
        covered = !events.empty? && events.count { |event| bottom_stem_xs.any? { |x| (x - event[:x]).abs <= 6 } } >= 0.8 * events.length
        beam_segments = if bottom_side && bottom_stem_xs.size >= 5 && !stem_marks(segments, top).empty?
          segments.reject do |x1, y1, x2, y2|
            (y1 - y2).abs < 0.8 && (x2 - x1).abs >= 60 && other_ys.any? { |other_y| (y1 - other_y).abs <= 0.6 }
          end
        else
          segments
        end
        events.each do |event|
          stroke_count = beam_count_for_event(event[:x], beam_segments, top)
          filled = stroke_count.nil? ? filled_beam_count(event[:x], filled_beams, top) : nil
          event[:stroke_beam_count] = stroke_count
          event[:filled_beam] = !filled.nil?
          # A stem with no beam is a quarter, or an eighth with a flag.
          event[:beam_count] = stroke_count || filled || stem_beam_count(event[:x], stems, curve_boxes)
        end
        events.each { |event| event[:dotted] = event[:notes].any? { |note| note[:dotted] } }
        silent_stems = silent_stem_positions(segments, top, start, finish, events)

        result << {
          page: 0, top: top, bottom: bottom, bars: bars, repeat_barlines: repeat_barlines,
          events: events, silent_stems: silent_stems, segments: segments, curve_boxes: curve_boxes, texts: texts,
          beam_rects: beam_rects
        }
        cursor += 5
      end
      result
    end

    # Filled and stroked copies of one barline: a rectangle on the stroke is
    # always a copy, and TablEdit's filled copy of the system-edge bar can sit
    # a few points off it. A rectangle with another one close by is a printed
    # repeat or double bar (thick and thin), so only a lone one is a copy.
    def unmatched_barline_rects(rect_bars, stroke_bars)
      others = rect_bars.reject do |rect_bar|
        stroke_bars.any? { |stroke_bar| (stroke_bar - rect_bar).abs < BARLINE_COINCIDENT_GAP }
      end
      others.reject do |rect_bar|
        stroke_bars.any? { |stroke_bar| (stroke_bar - rect_bar).abs < BARLINE_CLUSTER_GAP } &&
          others.none? { |other| other != rect_bar && (other - rect_bar).abs < BARLINE_CLUSTER_GAP }
      end
    end

    # A closing double barline is a thin stroke and a thick one a few points
    # apart; the thin stroke is not a measure boundary. A filled Quartz
    # barline leaves a 5 pt gap that the stroke tolerance does not merge, and
    # the 5 pt measure it made could not be built. Boundaries within
    # CLOSING_BAR_STROKE_GAP of the last barline are folded into it.
    def without_closing_double_bar_strokes(bars)
      return bars if bars.length < 3

      last = bars.last
      bars[0..-2].reject { |x| last - x <= CLOSING_BAR_STROKE_GAP } + [ last ]
    end

    def silent_stem_positions(segments, top, start, finish, events)
      candidates = segments.filter_map do |x1, y1, x2, y2|
        next unless (x1 - x2).abs < 0.8
        next unless [ x1, x2 ].min >= start + 5 && [ x1, x2 ].max < finish - 2

        low, high = [ y1, y2 ].minmax
        next unless high < top - 4 && low >= top - 20
        next unless (high - low).between?(7, 13)
        x = (x1 + x2) / 2.0
        next if events.any? { |event| (event[:x] - x).abs <= 3 }

        x
      end
      unique_sorted(candidates, 3.0)
    end

    def assign_time_signature_markers(page_systems, markers, time_signature: nil)
      page_systems.each do |system|
        system[:time_signature_changes] = {}
        markers.each do |marker|
          next unless marker[:y].between?(system[:top] - 18, system[:bottom] + 18)

          measure_offset, distance = system[:bars][0...-1].each_with_index.map do |bar, index|
            [ index, (marker[:x] - bar).abs ]
          end.min_by(&:last)
          next unless distance <= 24

          signature = marker.slice(:numerator, :denominator)
          signature[:numerator] ||= time_signature&.fetch(:numerator, nil)
          system[:time_signature_changes][measure_offset] = signature
        end
      end
    end

    def parenthesized_note?(item, texts)
      return true if item[:text].start_with?("(") && item[:text].end_with?(")")

      left = texts.any? do |candidate|
        candidate[:text] == "(" && candidate[:x] < item[:x] && item[:x] - candidate[:x] <= 8 &&
          (candidate[:y] - item[:y]).abs <= 1.5
      end
      # Multi-digit frets keep the first digit's x; anchor the closing
      # parenthesis to the last digit so two-digit ghosts are detected.
      anchor = item[:end_x] || item[:x]
      right = texts.any? do |candidate|
        candidate[:text] == ")" && candidate[:x] > anchor && candidate[:x] - anchor <= 8 &&
          (candidate[:y] - item[:y]).abs <= 1.5
      end
      left && right
    end

    def duration_dot?(item, texts)
      anchor = item[:end_x] || item[:x]
      texts.any? do |candidate|
        candidate[:text] == "." && candidate[:x] > anchor && candidate[:x] - anchor <= 8 &&
          (candidate[:y] - item[:y]).abs <= 1.5
      end
    end

    def repeat_barlines(raw_bars, curve_boxes, top, bottom, start, finish)
      bars = raw_bars.sort.uniq
      circles = circle_centers_for(curve_boxes).select do |x, y|
        x.between?(start - 20, finish + 20) && y.between?(top - 2, bottom + 2)
      end
      pairs = bars.each_cons(2).filter_map do |left, right|
        next unless (right - left).between?(1.0, 4.5)

        pair = [ left, right ]
        direction = if repeat_dots?(circles, pair, side: :right)
          "forward"
        elsif repeat_dots?(circles, pair, side: :left)
          "backward"
        end
        next unless direction

        { boundary: pair.sum / 2.0, direction: direction }
      end
      # A repeat sign whose bar and thin stroke merged into one stroke has no
      # pair; its dots are read against that single stroke.
      singles = bars.filter_map do |bar|
        next if pairs.any? { |found| (found[:boundary] - bar).abs < 6 }

        direction = if repeat_dots?(circles, [ bar, bar ], side: :right)
          "forward"
        elsif repeat_dots?(circles, [ bar, bar ], side: :left)
          "backward"
        end
        { boundary: bar, direction: direction } if direction
      end
      (pairs + singles).uniq.sort_by { |found| found[:boundary] }
    end

    # Every system of a page asks for the same page's circles, so the centers
    # are found once per list of curve boxes (kept by identity).
    def circle_centers_for(curve_boxes)
      @circle_centers ||= {}.compare_by_identity
      @circle_centers.fetch(curve_boxes) { @circle_centers[curve_boxes] = circle_centers(curve_boxes) }
    end

    def circle_centers(curve_boxes)
      points = curve_boxes.filter_map do |box|
        next unless box[:width] <= 4 && box[:height] <= 4

        [ box[:x], box[:y] ]
      end
      groups = []
      points.sort_by { |x, y| [ y, x ] }.each do |point|
        group = groups.find { |candidate| candidate.any? { |x, y| (x - point[0]).abs <= 4 && (y - point[1]).abs <= 4 } }
        group ? group << point : groups << [ point ]
      end
      groups.filter_map do |group|
        next if group.length < 3

        [ group.sum { |x, _y| x } / group.length, group.sum { |_x, y| y } / group.length ]
      end
    end

    def repeat_dots?(circles, pair, side:)
      left, right = pair
      candidates = circles.select do |x, _y|
        distance = side == :right ? x - right : left - x
        distance.between?(0.5, 18)
      end
      candidates.combination(2).any? do |first, second|
        (first[0] - second[0]).abs <= 3 && (first[1] - second[1]).abs.between?(6, 14)
      end
    end

    def beam_count_for_event(x, segments, top)
      lines = segments.filter_map do |x1, y1, x2, y2|
        next unless (y1 - y2).abs < 0.8
        next unless [ x1, x2 ].min <= x + 4 && [ x1, x2 ].max >= x - 4
        next unless (x2 - x1).abs >= 6

        y = (y1 + y2) / 2.0
        next unless y.between?(top - 28, top - 4)

        y
      end
      return nil if lines.empty?

      [ unique_sorted(lines, 1.5).length, 2 ].min
    end

    # A stem runs from the rhythm band up into the staff: a vertical stroke
    # that ends a few points below the staff's lowest line and reaches into
    # the staff. A barline runs the full staff height, so it is not a stem.
    def stem_marks(segments, top)
      segments.filter_map do |x1, y1, x2, y2|
        next unless (x1 - x2).abs <= 0.8

        low, high = [ y1, y2 ].minmax
        next unless low.between?(top - 30, top - 6) && (high >= top - 1 || high <= top - 6)

        # A stem that does not reach the staff is a half note's stub.
        { x: (x1 + x2) / 2.0, low: low, half: high <= top - 6 }
      end
    end

    # The stem nearest the event gives a count of 0 (a quarter), or 1 when a
    # flag (a small curve at the stem's end) is printed; a stub that starts
    # well below the staff is a half (-1). No stem gives nil.
    def stem_beam_count(x, stems, curve_boxes)
      stem = stems.select { |candidate| (candidate[:x] - x).abs <= 6 }.min_by { |candidate| (candidate[:x] - x).abs }
      return unless stem

      flag = curve_boxes.any? do |box|
        box[:width].to_f <= 8 && (box[:x] - stem[:x]).abs <= 6 && box[:y].between?(stem[:low] - 3, stem[:low] + 5)
      end
      return -1 if stem[:half]

      flag ? 1 : 0
    end

    # Filled beams are flat bars one level per beam, the levels a few points
    # apart. The closest group of levels to the staff is the event's beam; a
    # bar further off is a stub or a flag, not a beam.
    def filled_beam_count(x, bars, top)
      ys = bars.filter_map do |x1, y1, x2, _y2|
        y1 if [ x1, x2 ].min <= x + 4 && [ x1, x2 ].max >= x - 4 && (x2 - x1).abs >= 6 && y1.between?(top - 28, top - 4)
      end
      return if ys.empty?

      groups = []
      ys.sort.each do |y|
        if groups.last && y - groups.last.last <= FILLED_BEAM_LEVEL_GAP
          groups.last << y
        else
          groups << [ y ]
        end
      end
      beam_group = groups.max_by { |group| [ [ unique_sorted(group, 1.5).length, 2 ].min, group.max ] }
      [ unique_sorted(beam_group, 1.5).length, 2 ].min
    end

    def spacing_rhythm_positions(left, right, event_xs, measure_ticks, step, dotted_indices: [], triplet_starts: [])
      return if event_xs.length < 2

      width = right - left
      return if event_xs.first - left > width * 0.15

      gaps = event_xs.each_cons(2).map { |first, second| second - first }
      forced_indices = (dotted_indices + triplet_starts.flat_map { |start| [ start, start + 1 ] }).to_set
      base = gaps.each_index.reject { |index| forced_indices.include?(index) }.map { |index| gaps[index] }.min || gaps.min
      return if base <= 0

      forced_dotted_gaps = dotted_indices.to_set
      forced_triplet_gaps = triplet_starts.flat_map { |start| [ start, start + 1 ] }.to_set
      multipliers = gaps.each_index.map do |index|
        if forced_dotted_gaps.include?(index)
          3
        elsif forced_triplet_gaps.include?(index)
          0.5
        else
          (gaps[index] / base) >= 1.4 ? 2 : 1
        end
      end
      predicted = gaps.each_index.filter_map do |index|
        next if forced_dotted_gaps.include?(index) || forced_triplet_gaps.include?(index)

        (gaps[index] - base * multipliers[index]).abs
      end
      return if predicted.any? && forced_dotted_gaps.empty? && forced_triplet_gaps.empty? && predicted.sum / gaps.sum > 0.2

      positions = [ 0 ]
      multipliers.each { |multiplier| positions << positions.last + (multiplier * step).round }
      return if positions.last > measure_ticks - step

      positions
    end

    # A printed triplet bracket is stronger timing evidence than the local x
    # spacing. The PDF uses a three-note eighth-note triplet to fill one
    # quarter-note span, so solve the remaining events against that fixed
    # duration pattern and retain the triplet metadata for MusicXML.
    # Events read a filled beam where no stroke gave a count.
    def filled_beam_used?(events)
      events.any? { |event| event[:filled_beam] }
    end

    def stroke_only_events(events)
      events.map do |event|
        event.key?(:stroke_beam_count) ? event.merge(beam_count: event[:stroke_beam_count]) : event
      end
    end

    def triplet_rhythm_positions(events, measure_ticks, triplet_starts, known: {})
      return if triplet_starts.empty? || events.empty?

      quarter_ticks = MEASURE_TICKS / 4.0
      triplet_unit = quarter_ticks / 3.0
      durations = Array.new(events.length)
      triplet_starts.each do |start|
        return if start.negative? || start + 2 >= events.length
        return if (start...(start + 3)).any? { |index| durations[index] }

        3.times { |offset| durations[start + offset] = triplet_unit }
      end

      remaining = durations.each_index.select { |index| durations[index].nil? }
      candidates = [ quarter_ticks, quarter_ticks / 2.0, quarter_ticks / 4.0 ]
      # A printed rest with a known duration keeps that duration.
      # Patterns whose durations already exceed the bar are dropped as they
      # are built. A bar that still has too many patterns is left to spacing.
      choices_by_index = remaining.map { |index| known.key?(index) ? [ known[index] ] : candidates }
      assignments = [ [ 0.0, [] ] ]
      choices_by_index.each do |choices|
        assignments = assignments.flat_map do |total, pattern|
          choices.filter_map do |candidate|
            next if total + candidate > measure_ticks + 0.5

            [ total + candidate, pattern + [ candidate ] ]
          end
        end
        return if assignments.length > TRIPLET_ASSIGNMENT_LIMIT
      end
      assignments = assignments.map(&:last)
      solutions = assignments.filter_map do |assignment|
        candidate_durations = durations.dup
        remaining.each_with_index { |index, assignment_index| candidate_durations[index] = assignment[assignment_index] }
        next unless (candidate_durations.sum - measure_ticks).abs < 0.5

        [ candidate_durations, gap_pattern_error(candidate_durations, events) ]
      end
      return if solutions.empty?

      best_error = solutions.map(&:last).min
      winners = solutions.select { |solution| (solution.last - best_error).abs < 0.0001 }
      return unless winners.length == 1

      positions = [ 0 ]
      cursor = 0.0
      winners.first.first[0...-1].each do |duration|
        cursor += duration
        positions << cursor.round
      end
      positions
    end

    # A triplet bracket can end at a barline with only its first note printed;
    # the remaining two slots are silent stems. Keep those rests explicit so
    # the printed note gets the first triplet duration instead of a quarter.
    def triplet_rest_positions(events, event_positions, measure_ticks, triplet_starts)
      return [] unless events.any? && event_positions.length == events.length

      triplet_unit = (MEASURE_TICKS / 4.0) / 3.0
      triplet_starts.filter_map do |start|
        next unless start == events.length - 1

        first_position = event_positions.fetch(start)
        positions = [ 1, 2 ].map { |offset| (first_position + offset * triplet_unit).round }
        next unless (first_position + 3 * triplet_unit - measure_ticks).abs < 0.5

        positions
      end.flatten
    end

    # Duration dots are explicit evidence, but their glyphs are not always
    # aligned with the printed spacing. Solve the dotted measure on the
    # available rhythmic grid and require the durations to fill the measure.
    # This also anchors a dotted opening note at the start of a measure whose
    # clef or time-signature glyphs create a large visual left margin.
    def dotted_rhythm_positions(left, right, events, measure_ticks, step, dotted_indices)
      return if dotted_indices.empty? || events.empty? || step <= 0 || (measure_ticks % step).positive?

      total_steps = measure_ticks / step
      candidates = events.each_index.map do |index|
        values = if dotted_indices.include?(index)
          [ 3, 6, 12, 24 ]
        else
          [ 1, 2, 4, 8, 16, 32 ]
        end
        values.select { |value| value <= total_steps }
      end
      return if candidates.any?(&:empty?)

      solutions = []
      search = lambda do |index, pattern, sum|
        return if solutions.length > 4096 || sum > total_steps

        if index == candidates.length
          solutions << [ pattern, gap_pattern_error(pattern, events) ] if sum == total_steps
          return
        end

        remaining = candidates[index..]
        minimum = remaining.sum { |options| options.min }
        maximum = remaining.sum { |options| options.max }
        return if sum + minimum > total_steps || sum + maximum < total_steps

        candidates[index].each do |duration|
          if index.positive? && dotted_indices.include?(index - 1) && !dotted_indices.include?(index)
            next unless pattern.last && pattern.last == duration * 3
          end
          search.call(index + 1, pattern + [ duration ], sum + duration)
        end
      end
      search.call(0, [], 0)
      return if solutions.empty? || solutions.length > 4096

      best_error = solutions.map(&:last).min
      winners = solutions.select { |solution| (solution.last - best_error).abs < 0.0001 }
      return unless winners.length == 1

      positions = [ 0 ]
      winners.first.first[0...-1].each { |duration| positions << positions.last + duration * step }
      positions
    end

    def dotted_event_indices(system, events, left, right)
      dots = curve_dot_centers(system[:curve_boxes])
      events.each_index.filter do |index|
        event = events[index]
        next true if event[:dotted]
        next false unless event[:notes].any?

        dots.any? do |dot|
          dot[:x].between?(event[:x] + 2, event[:x] + 10) &&
            dot[:x].between?(left + 4, right - 2) && dot[:y].between?(system[:top] - 22, system[:top] + 5)
        end
      end
    end

    # A dotted 16th needs a 32nd-note grid. Dense dotted patterns are the
    # reliable PDF evidence that the coarser spacing pass would otherwise miss
    # that subdivision (the stems/beams themselves are often font outlines).
    def fine_dotted_grid?(dotted_indices, events)
      return false unless dotted_indices.length >= 3 && events.length >= 6

      every_third = dotted_indices.each_cons(2).all? { |first, second| second - first == 3 }
      dotted_pairs = dotted_indices.each_cons(2).any? { |first, second| second == first + 1 }
      every_third || dotted_pairs
    end

    # Recover the two compact patterns used by TablEdit's beamed PDF output:
    #
    #   dotted 8th, 32nd, 32nd, dotted 8th, ...
    #   dotted 16th, dotted 16th, 16th, ...
    #
    # The beam paths are not exposed as line segments by PDF::Reader, but the
    # duration dots and repeated event shape are selectable text evidence.
    def beamed_dotted_rhythm_positions(events, measure_ticks, step, dotted_indices)
      return if step != 32 || dotted_indices.empty? || events.empty?

      total_steps = measure_ticks / step
      durations = Array.new(events.length)

      if dotted_indices.each_cons(2).all? { |first, second| second - first == 3 }
        dotted_indices.each { |index| durations[index] = 6 }
        durations.each_index { |index| durations[index] ||= 1 }
        return rhythm_positions_from_durations(durations, total_steps)
      end

      pair_starts = dotted_indices.select do |index|
        dotted_indices.include?(index + 1) && !dotted_indices.include?(index + 2)
      end
      pair_starts.each do |index|
        durations[index, 3] = [ 3, 3, 2 ]
      end
      return if durations.none?

      remaining = durations.each_index.select { |index| durations[index].nil? }
      assigned = durations.compact.sum
      remainder = total_steps - assigned
      if remaining.length.positive? && remainder.positive? && (remainder % remaining.length).zero?
        value = remainder / remaining.length
        # A positive integer remainder divisible by the number of slots
        # gives each remaining slot at least one step.
        remaining.each { |index| durations[index] = value }
        return rhythm_positions_from_durations(durations, total_steps)
      end

      nil
    end

    def rhythm_positions_from_durations(durations, total_steps)
      return unless durations.all?(&:positive?) && durations.sum == total_steps

      positions = [ 0 ]
      durations[0...-1].each { |duration| positions << positions.last + duration * 32 }
      positions
    end

    # Each measure of a page asks for the same page's dots, so they are found
    # once per list of curve boxes (kept by identity).
    def curve_dot_centers(boxes)
      @curve_dot_centers ||= {}.compare_by_identity
      @curve_dot_centers.fetch(boxes) { @curve_dot_centers[boxes] = find_curve_dot_centers(boxes) }
    end

    def find_curve_dot_centers(boxes)
      points = boxes.to_a.filter_map do |box|
        next unless box[:width].to_f <= 1.5 && box[:height].to_f <= 1.5

        [ box[:x].to_f, box[:y].to_f ]
      end
      groups = []
      points.each do |point|
        group = groups.find { |candidate| candidate.any? { |other| (other[0] - point[0]).abs <= 2 && (other[1] - point[1]).abs <= 2 } }
        group ? group << point : groups << [ point ]
      end
      groups.filter_map do |group|
        next if group.length < 4

        { x: group.sum(&:first) / group.length, y: group.sum(&:last) / group.length }
      end
    end

    def triplet_event_starts(system, events, left, right)
      labels = system[:texts].to_a.select do |item|
        triplet_marker_label?(system, item, events, left, right)
      end
      labels.filter_map do |label|
        if events.any? && label[:x] > events.last[:x] + 5
          next events.length - 1
        end

        candidates = events.each_cons(3).with_index.filter_map do |group, index|
          next unless group.all? { |event| event[:notes].any? }
          next unless label[:x].between?(group.first[:x] - 8, group.last[:x] + 8)

          [ ((group.first[:x] + group.last[:x]) / 2.0 - label[:x]).abs, index ]
        end
        match = candidates.min_by(&:first)
        match.last if match && match.first <= 12
      end.uniq
    end

    PAGE_NUMBER_RUN = %r{\bPage\s*\d+\s*/\s*\d+\b}i

    # Characters on the item's text line near it, read left to right, make a
    # page number ("Page 1 / 3") when they match: the item is then page furniture.
    def page_number_run?(system, item)
      line = Array(system[:texts]).select do |text|
        (text[:y] - item[:y]).abs <= 3 && (text[:x] - item[:x]).abs <= 80
      end
      line.sort_by { |text| text[:x] }.map { |text| text[:text].to_s }.join.match?(PAGE_NUMBER_RUN)
    end

    def cover?(x1, x2, y, item)
      (y - item[:y]).abs <= 14 && [ x1, x2 ].min <= item[:x] + 3 && [ x1, x2 ].max >= item[:x] - 3
    end

    def triplet_marker_label?(system, item, events, left, right)
      return false unless item[:text].to_s.strip == "3" && item[:x].between?(left - 8, right + 8)
      # The "3" of a page number ("Page 1 / 3") is page furniture, not a triplet.
      return false if page_number_run?(system, item)
      # A triplet's "3" sits on its beam (a stroke or a filled bar that covers it):
      # a fingering "3" has none.
      beam = Array(system[:segments]).any? { |x1, y1, x2, y2| (y1 - y2).abs < 0.8 && (x2 - x1).abs >= 6 && cover?(x1, x2, y1, item) } ||
             Array(system[:beam_rects]).any? { |x1, y1, x2, _y2| (x2 - x1).abs >= 6 && cover?(x1, x2, y1, item) }
      return false unless beam

      top = system[:top].to_f
      bottom = system.fetch(:bottom, top).to_f
      below_staff = item[:y].between?(top - 45, top - 5)
      end_of_measure = if system[:bars].to_a.length >= 2
        system[:bars].each_cons(2).any? do |measure_left, measure_right|
          next false unless item[:x].between?(measure_left - 8, measure_right + 8)

          measure_events = events.select { |event| event[:x].between?(measure_left + 4, measure_right - 2) }
          measure_events.any? && item[:x] > measure_events.last[:x] + 5
        end
      else
        events.any? && item[:x] > events.last[:x] + 5
      end
      above_staff_end_marker = item[:y].between?(bottom + 5, bottom + 45) && end_of_measure
      below_staff || above_staff_end_marker
    end

    def silent_positions(system, left, right, events, event_positions, step, measure_ticks)
      stems = system[:silent_stems].to_a.select { |x| x.between?(left + 4, right - 2) }
      return [] if stems.empty?

      note_indices = events.each_index.select { |index| events[index][:notes].any? }
      return [] if note_indices.empty?

      note_xs = note_indices.map { |index| events[index][:x] }
      note_positions = note_indices.map { |index| event_positions[index] }
      gaps = note_xs.each_cons(2).map { |first, second| second - first }.select { |gap| gap > 1.5 }
      base_gap = gaps.min
      return [] unless base_gap&.positive?

      stems.filter_map do |x|
        if x < note_xs.first
          index = note_xs.each_index.find { |i| note_xs[i] > x }
          distance = ((note_xs[index] - x) / base_gap).round
          note_positions[index] - [ distance, 1 ].max * step
        elsif x > note_xs.last
          distance = ((x - note_xs.last) / base_gap).round
          note_positions.last + [ distance, 1 ].max * step
        else
          index = note_xs.each_index.find { |i| note_xs[i] > x }
          left_position = note_positions[index - 1]
          right_position = note_positions[index]
          fraction = (x - note_xs[index - 1]).to_f / (note_xs[index] - note_xs[index - 1])
          (left_position + fraction * (right_position - left_position)).round
        end.clamp(0, measure_ticks - step)
      end.uniq
    end

    # TablEdit renders ties as small Bézier curves. PDF::Reader exposes the
    # curves as paired narrow boxes rather than as semantic marks, so pair the
    # boxes with the two adjacent note events and use the curve's vertical
    # offset to select the tied string.
    def ties_for_measure(system, measure, events, event_positions, left, right)
      spans = tie_spans(system).select do |span|
        span[:left].between?(left + 4, right - 2) && span[:right].between?(left + 4, right + 4)
      end
      spans.flat_map do |span|
        pair = events.each_cons(2).find do |first, second|
          span[:left] > first[:x] + 3 && span[:left] < second[:x] &&
            span[:right] >= second[:x] - 2 && span[:right] <= second[:x] + 5
        end
        next [] unless pair

        first, second = pair
        first_index = events.index(first)
        second_index = events.index(second)
        # The pair comes directly from events.each_cons above.
        common = first[:notes].filter_map do |source|
          destination = second[:notes].find do |candidate|
            candidate[:string] == source[:string] && candidate[:fret] == source[:fret]
          end
          next unless destination
          next unless (span[:y] - source[:y]).between?(4, 11)

          source[:string]
        end
        common.flat_map do |string|
          [
            { measure: measure, position: event_positions.fetch(first_index), string: string, type: "start" },
            { measure: measure, position: event_positions.fetch(second_index), string: string, type: "stop" }
          ]
        end
      end
    end

    def tie_spans(system)
      boxes = system[:curve_boxes].to_a.select do |box|
        box[:width].to_f.between?(5, 12) && box[:height].to_f <= 3 &&
          box[:x].to_f.between?(system[:bars].first + 4, system[:bars].last + 4) &&
          box[:y].to_f.between?(system[:top] - 5, system[:bottom] + 8)
      end
      boxes.combination(2).filter_map do |first, second|
        first, second = [ first, second ].sort_by { |box| box[:x].to_f }
        next unless (first[:y].to_f - second[:y].to_f).abs <= 2
        next unless (second[:x].to_f - first[:x].to_f).between?(8, 16)
        next unless (second[:x].to_f - first[:x].to_f - first[:width].to_f).between?(3, 8)

        { left: first[:x].to_f, right: second[:x].to_f + second[:width].to_f,
          y: (first[:y].to_f + second[:y].to_f) / 2.0 }
      end.uniq { |span| span.values.map { |value| value.round(2) } }
    end

    def metadata(pages, systems)
      sections = []
      chords = []
      endings = []
      techniques = []
      fingerings = []
      systems.each do |system|
        page_texts = pages[system[:page]][:texts]
        technique_texts = system[:texts].to_a
        technique_texts = page_texts if technique_texts.empty?
        sections.concat(sections_for_system(system, page_texts))
        chords.concat(chords_for_system(system, page_texts))
        endings.concat(endings_for_system(system, page_texts))
        endings.concat(raster_endings_for_system(system))
        techniques.concat(techniques_for_system(system, technique_texts))
        techniques.concat(vector_slide_techniques_for_system(system))
        fingerings.concat(fingerings_for_system(system, fingering_texts_for_system(system, technique_texts)))
      end
      {
        sections: deduplicate_metadata(sections),
        chords: deduplicate_metadata(chords),
        chord_diagrams: chord_diagrams_for_pages(pages),
        endings: deduplicate_metadata(endings),
        repeats: deduplicate_metadata(repeat_metadata(systems) + raster_repeat_start_metadata(systems)),
        lyrics: lyrics(pages),
        techniques: deduplicate_metadata(techniques),
        fingerings: deduplicate_metadata(fingerings),
        tempo: tempo(pages)
      }
    end

    def raster_endings_for_system(system)
      system.fetch(:raster_endings, []).each_with_index.map do |ending, index|
        number = ending.fetch(:number, index + 1).to_s
        measure = system.fetch(:measure_start, 0) + ending.fetch(:first_measure, 0)
        { measure: measure, location: "left", number: number, type: "start", confidence: "high" }
      end
    end

    def fingering_texts_for_system(system, fallback)
      return fallback unless system[:raster]

      page_texts = system.fetch(:page_texts, []).filter_map do |item|
        value = normalize_raster_fingering_label(item[:text])
        value ? item.merge(text: value) : nil
      end
      raster_texts = system.fetch(:raster_fingering_texts, [])
      return raster_texts if page_texts.empty?

      uncovered = raster_texts.reject do |raster_item|
        page_texts.any? do |page_item|
          (page_item[:x] - raster_item[:x]).abs <= 10 && (page_item[:y] - raster_item[:y]).abs <= 5
        end
      end
      first_event = system[:events].to_a.first
      if first_event && page_texts.any? { |item| item[:text].to_s.strip == "M" && (item[:x] - first_event[:x]).abs <= 8 }
        stacked_i = raster_texts.find { |item| item[:text] == "I" && (item[:x] - first_event[:x]).abs <= 16 }
        uncovered << stacked_i if stacked_i && !uncovered.include?(stacked_i)
      end
      page_texts + uncovered
    end

    def chord_diagrams_for_pages(pages)
      diagrams = []
      pages.each do |page|
        diagrams.concat(chord_diagrams_for_page(page[:texts], page[:segments] || [], page[:curve_boxes] || []))
      end
      diagrams.uniq { |diagram| diagram[:name] }
    end

    def chord_diagrams_for_page(texts, segments, curve_boxes)
      chord_diagram_grids(segments).filter_map do |grid|
        label = texts.filter_map do |item|
          next unless item[:x].between?(grid[:left] - 12, grid[:right] + 12)
          next unless item[:y].between?(grid[:top] + 3, grid[:top] + 14)

          name = normalize_chord(item[:text])
          next if name.empty?

          [ (item[:x] - (grid[:left] + grid[:right]) / 2.0).abs, name ]
        end.min_by(&:first)&.last
        next unless label

        markers = chord_marker_centers(grid, curve_boxes)
        next unless markers.length == grid[:columns].length && markers.all?

        frets = markers.map { |marker| chord_marker_fret(marker, grid) }
        next unless frets.all?

        {
          name: label,
          strings: frets.reverse + [ -1 ],
          first_fret: 1,
          confidence: "high"
        }
      end
    end

    def chord_diagram_grids(segments)
      verticals = segments.filter_map do |x1, y1, x2, y2|
        next unless (x1 - x2).abs < 0.8 && (y1 - y2).abs.between?(18, 30)

        { x: (x1 + x2) / 2.0, top: [ y1, y2 ].max, bottom: [ y1, y2 ].min }
      end.sort_by { |line| line[:x] }
      horizontals = segments.filter_map do |x1, y1, x2, y2|
        next unless (y1 - y2).abs < 0.8 && (x1 - x2).abs.between?(8, 24)

        { left: [ x1, x2 ].min, right: [ x1, x2 ].max, y: (y1 + y2) / 2.0 }
      end

      grids = []
      verticals.each do |anchor|
        compatible = verticals.select do |line|
          (line[:top] - anchor[:top]).abs <= 1 && (line[:bottom] - anchor[:bottom]).abs <= 1
        end
        (3..6).each do |column_count|
          compatible.each_cons(column_count) do |columns|
            next unless columns.each_cons(2).all? { |first, second| (second[:x] - first[:x]).between?(3, 8) }

            left = columns.first[:x]
            right = columns.last[:x]
            top = columns.map { |line| line[:top] }.sum / columns.length
            bottom = columns.map { |line| line[:bottom] }.sum / columns.length
            grid_lines = horizontals.select do |line|
              line[:left].between?(left - 1.2, left + 1.2) && line[:right].between?(right - 1.2, right + 1.2) &&
                line[:y].between?(bottom - 1.2, top + 1.2)
            end
            next if grid_lines.length < 3

            grids << { columns: columns.map { |line| line[:x] }, left: left, right: right, top: top, bottom: bottom,
                       boundaries: (grid_lines.map { |line| line[:y] } + [ top, bottom ]).uniq.sort.reverse }
          end
        end
      end
      grids.uniq { |grid| grid.values_at(:left, :right, :top, :bottom).map { |value| value.round(1) } }
    end

    def chord_marker_centers(grid, curve_boxes)
      grid[:columns].map do |column|
        boxes = curve_boxes.select do |box|
          next false unless (box[:x] - column).abs <= 2.5

          box[:y].between?(grid[:bottom] - 2, grid[:top] + 10) && box[:width] <= 4 && box[:height] <= 4
        end.sort_by { |box| box[:y] }
        groups = []
        boxes.each do |box|
          if groups.empty? || box[:y] - groups.last.last[:y] > 2.5
            groups << [ box ]
          else
            groups.last << box
          end
        end
        group = groups.select { |candidate| candidate.length >= 3 }.max_by(&:length)
        next unless group

        { x: group.sum { |box| box[:x] } / group.length, y: group.sum { |box| box[:y] } / group.length }
      end
    end

    def chord_marker_fret(marker, grid)
      return 0 if marker[:y] > grid[:top] + 1
      return unless marker[:y].between?(grid[:bottom] - 1, grid[:top] + 1)

      grid[:boundaries].each_cons(2).with_index do |(upper, lower), index|
        return index + 1 if marker[:y].between?(lower - 1, upper + 1)
      end
      nil
    end

    def repeat_metadata(systems)
      systems.flat_map do |system|
        system.fetch(:repeat_barlines, []).filter_map do |repeat|
          boundary = system[:bars].index { |bar| (bar - repeat[:boundary]).abs <= 4.5 }
          next unless boundary

          if repeat[:direction] == "forward"
            { measure: system.fetch(:measure_start, 0) + boundary, location: "left", direction: "forward", confidence: "high" }
          elsif boundary.positive? || system.fetch(:measure_start, 0).positive?
            { measure: system.fetch(:measure_start, 0) + boundary - 1, location: "right", direction: "backward", confidence: "high" }
          end
        end
      end
    end

    def raster_repeat_start_metadata(systems)
      systems.flat_map do |system|
        endings = system.fetch(:raster_endings, [])
        next [] if endings.empty?

        ending = endings.first
        boundary = system[:bars].index do |bar|
          repeat = system.fetch(:repeat_barlines, []).find { |item| (item[:boundary] - bar).abs <= 4.5 }
          repeat && repeat[:direction] == "backward"
        end
        next [] unless boundary == ending[:last_measure] + 1

        [ {
          measure: system.fetch(:measure_start, 0) + ending[:first_measure],
          location: "left",
          direction: "forward",
          confidence: "high"
        } ]
      end
    end

    # The numerator of the printed signature is derived from the durations the
    # page actually shows. TablEdit lays a measure out on a grid of its
    # smallest subdivision, so the events and printed rests of a bar sit on
    # cells of one width, and a bar whose last event ends at the closing
    # barline is full: its cell count times the cell duration is its duration,
    # and the numerator follows from the printed denominator.
    def derive_time_signature_from_durations(time_signature, page_systems)
      return time_signature unless time_signature

      denominator = time_signature.fetch(:denominator, 4)
      return time_signature if time_signature[:numerator] == 6 && denominator == 8

      numerator = numerator_from_durations(page_systems, denominator)
      time_signature.merge(numerator: numerator || sparse_numerator(page_systems) || time_signature[:numerator] || 2)
    end

    def numerator_from_durations(page_systems, denominator)
      full = page_systems.flat_map do |system|
        system[:bars].each_cons(2).filter_map { |left, right| full_measure_grid(system, left, right) }
      end
      return nil if full.empty?

      # Each full bar is measured on its own grid: the cell width is the
      # notation scale, and TablEdit prints a 16th-note cell under 15pt wide.
      numerators = full.filter_map do |grid|
        cell_ticks = grid[:cell] < WIDE_GRID_CELL_PX ? GRID_CELL_TICKS : GRID_CELL_TICKS * 2
        numerator = (grid[:cells] * cell_ticks * denominator / MEASURE_TICKS.to_f).round
        numerator if numerator.between?(2, 9)
      end
      return numerators.tally.max_by { |numerator, count| [ count, numerator ] }[0] if numerators.any?

      # A full bar whose printed durations add up to exactly one measure is the
      # same measurement from the note values instead of the grid.
      exact = full.filter_map do |grid|
        (2..9).find { |numerator| (grid[:duration] - MEASURE_TICKS.to_f * numerator / denominator).abs <= 1.0 }
      end
      return nil if exact.empty?

      exact.tally.max_by { |numerator, count| [ count, -numerator ] }[0]
    end

    def full_measure_grid(system, left, right)
      onsets = (system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }.map { |event| event[:x] } +
                printed_rest_xs(system, left, right)).sort
      return nil if onsets.length < 2

      gaps = onsets.each_cons(2).map { |first, second| second - first }.select { |gap| gap > 1.5 }
      return nil if gaps.empty?

      cell = gaps.min
      usable = right - onsets.first
      # Events and printed rests are both bounded at right - 2, so usable is positive.
      return nil unless ((onsets.last - onsets.first + cell) / usable).between?(MIN_FULL_MEASURE_FILL, MAX_FULL_MEASURE_FILL)

      { cell: cell, cells: usable / cell, duration: printed_duration(system, left, right) }
    end

    def printed_duration(system, left, right)
      events = system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }
      return 0.0 if events.empty?

      quarter_ticks = MEASURE_TICKS / 4
      durations = events.map { |event| quarter_ticks / (2**event[:beam_count].to_i) }
      dotted_event_indices(system, events, left, right).each { |index| durations[index] *= 1.5 }
      triplet_event_starts(system, events, left, right).each do |start|
        3.times { |offset| durations[start + offset] = quarter_ticks / 3.0 if durations[start + offset] }
      end
      durations.sum
    end

    # A page whose bars all start late carries no full measure to measure. Its
    # printed gaps are then the only duration evidence: at TablEdit's notation
    # scale a gap of a 16th-note cell or wider means the bar is built from
    # 8th-note cells, and those sparse opening bars are 3/4.
    def sparse_numerator(page_systems)
      gaps = page_systems.flat_map do |system|
        system[:bars].each_cons(2).flat_map do |left, right|
          system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }.map { |event| event[:x] }
            .sort.each_cons(2).map { |first, second| second - first }
        end
      end.select { |gap| gap > 1.5 }.sort
      return nil if gaps.empty?

      gaps[gaps.length / 2] >= WIDE_GRID_CELL_PX ? 3 : 2
    end

    def deduplicate_metadata(items)
      result = []
      seen = Set.new
      items.sort_by { |item| [ item.fetch(:measure, 0), item.fetch(:position, 0), item.fetch(:text, item.fetch(:type, "")) ] }.each do |item|
        key = item.sort_by { |name, _| name.to_s }.to_h.to_a
        next if seen.include?(key)

        seen << key
        result << item
      end
      result
    end

    def sections_for_system(system, texts)
      texts.filter_map do |item|
        label = item[:text].gsub(/\s+/, " ").strip
        next unless section_label?(system, item, label)
        next unless near_system?(system, item[:x], item[:y], 42)

        target = metadata_system_for_overflow(system, item[:x])
        measure, position = measure_position(target, item[:x])
        # PDF y grows upward: a label under the staff's lowest line is below it.
        { measure: measure, position: position, text: label, confidence: "high", below: item[:y] < system[:top] }
      end
    end

    def endings_for_system(system, texts)
      return [] unless system[:bars].length >= 2

      labels = combined_marker_texts(texts).filter_map do |item|
        value = item[:text].gsub(/\s+/, "").strip
        match = value.match(/\A([12])\.D\z/i)
        next [ item, match[1] ] if match
        next [ item, value[0] ] if value.match?(/\A[12]\.\z/)
      end

      labels.filter_map do |label, number|
        next unless label[:y] > system[:bottom] && label[:y] - system[:bottom] <= 42

        nearest_bar = system[:bars].min_by { |bar| (bar - label[:x]).abs }
        next unless (nearest_bar - label[:x]).abs <= 8

        measure, = measure_position(system, label[:x])
        { measure: measure, location: "left", number: number, type: "start", confidence: "high" }
      end
    end

    def chords_for_system(system, texts)
      candidates = texts.select do |item|
        item[:x].between?(system[:bars].first - 18, system[:bars].last + 18) &&
          item[:y].between?(system[:bottom] + 8, system[:bottom] + 35)
      end
      groups = []
      candidates.sort_by { |item| [ item[:y], item[:x] ] }.each do |item|
        group = groups.find do |candidate_group|
          (candidate_group.first[:y] - item[:y]).abs <= 4.0 && item[:x] - candidate_group.last[:x] <= 20
        end
        if group
          group << item
        else
          groups << [ item ]
        end
      end

      groups.filter_map do |group|
        label = normalize_chord(group.sort_by { |item| item[:x] }.map { |item| item[:text] }.join(" "))
        next if label.empty?

        item = group.first
        measure, position = measure_position(system, item[:x])
        { measure: measure, position: position, name: label, confidence: "high" }
      end
    end

    def normalize_chord(value)
      value = value.tr("!♭♯", "b♭#")
      value = value.gsub(/\s+/, " ").strip
      value = value.gsub(/\A([A-Ga-g])\s+([#b])/, '\1\2')
      suffix_pattern = "(?:Maj|Min|maj|min|major|minor|m|M|dim|aug|sus\\d*|7|maj7|min7|m7|dim7|aug7)"
      match = value.match(/\A([A-Ga-g](?:[#b])?)\s*(#{suffix_pattern})?\z/)
      return "" unless match

      root = match[1][0].upcase + match[1][1..]
      suffix = match[2]
      suffix = "min" if suffix == "m"
      return root unless suffix

      suffix.match?(/\A(?:\d|maj\d|min\d|m\d|dim\d|aug\d)/i) ? "#{root}#{suffix}" : "#{root} #{suffix}"
    end

    # Short diagonal paths are the slash in compact PDF slide notation such
    # as 0/5. They are separate from selectable text, so recover the slide
    # origin from the two note events that straddle the path.
    def vector_slide_techniques_for_system(system)
      events = system[:events].to_a.sort_by { |event| event[:x] }
      system[:segments].to_a.filter_map do |x1, y1, x2, y2|
        dx = (x2 - x1).abs
        dy = (y2 - y1).abs
        next unless dx.between?(2, 5) && dy.between?(2, 6)
        next unless [ y1, y2 ].min.between?(system[:top] - 2, system[:bottom] + 3)

        center_x = (x1 + x2) / 2.0
        previous = events.select { |event| event[:x] < center_x }.last
        following = events.find { |event| event[:x] > center_x }
        next unless previous && following && following[:x] - previous[:x] <= 15

        candidates = previous[:notes].filter_map do |source|
          destination = following[:notes].find do |candidate|
            candidate[:string] == source[:string]
          end
          next unless destination
          next unless (source[:y] - (y1 + y2) / 2.0 + 3).abs <= 4

          [ (source[:y] - (y1 + y2) / 2.0 + 3).abs, source ]
        end
        source = candidates.min_by(&:first)&.last
        next unless source

        measure, position = measure_position(system, source[:x])
        { measure: measure, position: position, string: source[:string], type: "slide", label: "s", confidence: "medium" }
      end
    end

    def techniques_for_system(system, texts)
      slides = slide_pairs(texts).filter_map do |before, target, slash|
        next unless near_system?(system, before[:x], before[:y], 42)

        centre = target[:y] + 3.6
        rows = 5.times.map { |index| system[:bottom] - index * (system[:bottom] - system[:top]) / 4.0 }
        string = (0...5).min_by { |index| (centre - rows[index]).abs }
        measure, position = measure_position(system, before[:x])
        # A slide into the arrival note, as TEF's tef-slide marker: "/" from below, "\\" from above.
        { measure: measure, position: position, string: string, type: "slide-in", label: slash, confidence: "high" }
      end
      slides + combined_marker_texts(texts).filter_map do |item|
        technique_items_for(item).filter_map do |label, x|
          technique = technique_type(label)
          next unless technique && near_system?(system, x, item[:y], 42)
          next unless technique_marker_position?(system, { x: x, y: item[:y] }, technique)

          note = technique_note(system, { x: x, y: item[:y] }, technique)
          target = metadata_system_for_overflow(system, x)
          note ||= technique_note(target, { x: x, y: item[:y] }, technique)
          next unless note

          measure, position = measure_position(target, note[:x])
          {
            measure: measure,
            position: position,
            string: note[:string],
            type: technique,
            label: label,
            confidence: %w[slide bend].include?(technique) ? "medium" : "high"
          }
        end
      end.flatten
    end

    # A merged text token can fuse several printed marks (two adjacent pull-offs
    # read as "PoPo"). Split only unambiguous clusters — hammer-on/pull-off runs
    # and thumb pairs — so chord names ("Bb") and words ("High", "Verse") never
    # split into phantom marks.
    def technique_items_for(item)
      label = item[:text].strip
      return [ [ label, item[:x] ] ] if technique_type(label)

      pieces = clustered_mark_pieces(label)
      return [] if pieces.nil? || pieces.length < 2

      width = [ label.length * 6.0, 12.0 ].max
      pieces.each_index.map { |index| [ pieces[index], item[:x] + (index + 0.5) * width / pieces.length ] }
    end

    def clustered_mark_pieces(value)
      low = value.strip.downcase
      pieces = []
      if low =~ /\A(?:ho|po|h)+\z/
        rest = low
        while rest.length.positive?
          if rest.start_with?("ho")
            pieces << "ho"; rest = rest[2..]
          elsif rest.start_with?("po")
            pieces << "po"; rest = rest[2..]
          else
            pieces << "h"; rest = rest[1..]
          end
        end
      elsif low =~ /\At{2,}\z/
        pieces = low.chars
      end
      pieces if pieces.length >= 2
    end

    def technique_marker_position?(system, item, technique = nil)
      bottom_margin = %w[hammer-on pull-off].include?(technique) ? 18 : 8
      item[:y].between?(system[:top] - 36, system[:bottom] + bottom_margin)
    end

    def fingerings_for_system(system, texts)
      texts.filter_map do |item|
        # TablEdit prints fingerings as letters (T/I/M/P) as well as digits.
        value = normalize_fingering_label(item[:text])
        next unless value
        next if triplet_marker_label?(system, item, system[:events].to_a, system[:bars].first, system[:bars].last)
        next if item[:y].between?(system[:top] - 8, system[:bottom] + 8)
        next unless item[:y].between?(system[:top] - 34, system[:bottom] + 34)
        next unless item[:x].between?(system[:bars].first - 18, system[:bars].last + 18)

        note = nearest_note(system, item[:x], 16)
        next unless note

        measure, position = measure_position(system, note[:x])
        { measure: measure, position: position, string: note[:string], value: value, confidence: "medium" }
      end
    end

    def normalize_fingering_label(value, raster: false)
      label = value.to_s.strip
      return "I" if raster && %w[1 | l].include?(label)
      return "T" if raster && label == "Hi"
      return label if label.match?(/\A[1-4TIMP]\z/)

      nil
    end

    def normalize_raster_fingering_label(value)
      label = normalize_fingering_label(value, raster: true)
      label if label&.match?(/\A[ITMP]\z/)
    end

    def technique_pair_valid?(technique, notes)
      current = notes.find do |note|
        note[:measure] == technique[:measure] && note[:position] == technique[:position] && note[:string] == technique[:string]
      end
      return false unless current

      following = notes.find do |note|
        note[:string] == current[:string] && ([ note[:measure], note[:position] ] <=> [ current[:measure], current[:position] ]) == 1
      end
      return false unless following
      return false if following[:measure] - current[:measure] > MAX_TECHNIQUE_MEASURE_GAP

      technique[:type] == "hammer-on" ? current[:fret] < following[:fret] : current[:fret] > following[:fret]
    end

    def technique_type(value)
      label = value.downcase.strip
      TECHNIQUE_LABELS[label] || TECHNIQUE_LABELS[label.gsub(/[\s._-]+/, "")]
    end

    def section_label?(system, item, label)
      return true if known_section_label?(label)
      return false if item[:y] >= system[:top] - 8
      return false unless label.length.between?(2, 32) && label.match?(/[a-zA-Z]/)
      return false if technique_type(label) || !normalize_chord(label).empty?
      # A row of fingering letters ("T I M") is not a section label.
      return false if label.match?(/\A[TIMP](?:\s+[TIMP])*\z/)
      return false if label.match?(/(?:page\s+\d|tuning|arranged|clawhammerbanjo|\.net)/i)

      true
    end

    # A known section word, optionally numbered: "Verse", "2nd break".
    def known_section_label?(label)
      SECTION_LABELS.include?(label.downcase.sub(/\A\d+(?:st|nd|rd|th)\s+/, ""))
    end

    def near_system?(system, x, y, vertical)
      x.between?(system[:bars].first - 18, system[:bars].last + 18) && y.between?(system[:top] - vertical, system[:bottom] + vertical)
    end

    def nearest_note(system, x, limit = 24)
      notes = system[:events].flat_map { |event| event[:notes] }
      return unless notes.any?

      note = notes.min_by { |candidate| (candidate[:x] - x).abs }
      note if (note[:x] - x).abs <= limit
    end

    def technique_note(system, item, technique)
      return nearest_note(system, item[:x]) if %w[thumb rake].include?(technique)

      notes = system[:events].flat_map { |event| event[:notes] }.sort_by { |note| [ note[:x], note[:string] ] }
      candidates = notes.filter_map do |current|
        following = notes.find { |note| note[:string] == current[:string] && note[:x] > current[:x] }
        next unless following
        next unless item[:x].between?(current[:x] - 8, following[:x] + 8)
        next unless technique_direction_valid?(technique, current, following)

        crosses_measure = system[:bars].each_cons(2).any? do |left, right|
          current[:x] < right && following[:x] >= right
        end
        [ crosses_measure, ((current[:x] + following[:x]) / 2.0 - item[:x]).abs, following[:x] - current[:x], current ]
      end
      candidates.min_by { |crosses_measure, distance, width, _current| [ crosses_measure ? 1 : 0, distance, width ] }&.last || nearest_note(system, item[:x])
    end

    def combined_marker_texts(texts)
      additions = []
      consumed = []
      texts.sort_by { |item| [ item[:y], item[:x] ] }.each_cons(2) do |first, second|
        next unless (first[:y] - second[:y]).abs <= 2
        next unless second[:x] > first[:x] && second[:x] - first[:x] <= 8

        value = "#{first[:text]}#{second[:text]}"
        next unless value.match?(/\A(?:[12]\.|[Pp][Oo]|[Ss][Ll])\z/)

        additions << { x: (first[:x] + second[:x]) / 2.0, y: (first[:y] + second[:y]) / 2.0, text: value }
        consumed.concat([ first, second ])
      end
      texts.reject { |item| consumed.include?(item) } + additions
    end

    def technique_direction_valid?(technique, current, following)
      return current[:fret] < following[:fret] if technique == "hammer-on"
      return current[:fret] > following[:fret] if technique == "pull-off"

      true
    end

    def metadata_system_for_overflow(system, _x)
      system
    end

    def measure_position(system, x)
      bars = system[:bars]
      measure_offset = [ bars.length - 2, 0 ].max
      bars[1..].each_with_index do |right, index|
        if x < right
          measure_offset = index
          break
        end
      end
      left = bars[measure_offset]
      right = bars[measure_offset + 1]
      measure_ticks = system[:measure_ticks_by_measure]&.[](measure_offset) ||
        system.fetch(:measure_ticks, MEASURE_TICKS)
      event_xs = system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }.map { |event| event[:x] }
      geometry = system[:measure_layouts]&.[](measure_offset)
      if geometry
        step = geometry[:step]
        layout = geometry[:layout]
      else
        step = position_step(left, right, event_xs, measure_ticks: measure_ticks)
        layout = position_layout(left, right, event_xs, measure_ticks, step)
      end

      matching_events = system[:events].select { |event| left + 4 <= event[:x] && event[:x] < right - 2 }
      nearest_event = matching_events.min_by { |event| (event[:x] - x).abs }
      if nearest_event && (nearest_event[:x] - x).abs <= 3
        rhythm_positions = system[:measure_rhythm_positions]&.[](measure_offset)
        index = matching_events.index(nearest_event)
        return [ system[:measure_start] + measure_offset, rhythm_positions[index] ] if rhythm_positions
      end

      [ system[:measure_start] + measure_offset, position(x, left, right, step: step,
        event_xs: event_xs, measure_ticks: measure_ticks, layout: layout) ]
    end

    def lyrics(pages)
      collected = []
      lyrics_started = false
      pages.each do |page|
        heading = page[:texts].find { |item| item[:text].match?(/\ALYRICS(?:\s*&\s*CHORDS)?\z/i) }
        if heading
          lyrics_started = true
          collected.concat(lyrics_items(page, maximum_y: heading[:y]).sort_by { |item| [ -item[:y], item[:x] ] })
        elsif lyrics_started && page[:systems].empty?
          collected.concat(lyrics_items(page).sort_by { |item| [ -item[:y], item[:x] ] })
        end
      end
      return collected.map { |item| item[:text].strip }.join("\n") if collected.any?

      candidates = pages.filter_map do |page|
        next if page[:systems].any?

        body = lyrics_items(page)
        body if body.length >= 4
      end
      return unless candidates.any?

      value = candidates.first.sort_by { |item| [ -item[:y], item[:x] ] }.map { |item| item[:text].strip }.reject(&:empty?).join("\n")
      value unless value.empty?
    end

    def lyrics_items(page, maximum_y: 735)
      page[:texts].select do |item|
        item[:y] < maximum_y && item[:y] > 55 && item[:x] < 120 &&
          !item[:text].match?(/\Alyrics(?:\s*&\s*chords)?\z/i) &&
          normalize_chord(item[:text]).empty? && !item[:text].match?(/\A\d{1,2}\z/)
      end
    end

    def tempo(pages)
      pages.each do |page|
        texts = page[:texts]
        texts.each do |item|
          value = item[:text]
          [
            /(?:tempo|bpm)\s*[:=]?\s*(\d{2,3})/i,
            /(?:m\.?\s*m\.?|mm)\s*[:=]?\s*(\d{2,3})/i,
            /(?:quarter(?:\s+note)?|q|[♩♪♫])\s*(?:=|at)\s*(\d{2,3})/i
          ].each do |pattern|
            match = value.match(pattern)
            return match[1].to_i if match
          end
        end

        texts.each do |symbol|
          next unless symbol[:text].match?(/(?:quarter|metronome|[♩♪♫])/i)

          texts.each do |number|
            next unless number[:text].match?(/\A\d{2,3}\z/)
            return number[:text].to_i if (symbol[:y] - number[:y]).abs <= 6 && number[:x] > symbol[:x] && number[:x] - symbol[:x] <= 96
          end
        end
      end
      nil
    end

    def position_step(left, right, event_xs, measure_ticks: MEASURE_TICKS)
      unique_xs = event_xs.compact.uniq.sort
      return POSITION_STEP if unique_xs.length < 2

      gaps = unique_xs.each_cons(2).map { |first, second| second - first }.select { |gap| gap > 1.5 }
      return POSITION_STEP if gaps.empty?

      subdivisions = (right - left) / gaps.min
      return 32 if subdivisions >= 24
      return 64 if subdivisions >= 12 || (measure_ticks == 768 && subdivisions >= 8) ||
        (measure_ticks <= 512 && subdivisions >= 6)

      POSITION_STEP
    end

    def position(x, left, right, step: nil, event_xs: [], measure_ticks: MEASURE_TICKS, layout: nil)
      step ||= position_step(left, right, event_xs, measure_ticks: measure_ticks)
      layout ||= position_layout(left, right, event_xs, measure_ticks, step)
      # An isolated note near the final quarter of a bar is printed with a
      # wider right margin than an eighth-note pickup. Keep it on the prior
      # grid line rather than rounding the text origin to the final eighth.
      if event_xs.length == 1 && ((right - x).to_f / (right - left)).between?(0.16, 0.25)
        return [ measure_ticks - (step * 2), 0 ].max
      end

      raw = ((x - left - layout[:left_margin]).to_f / layout[:usable].to_f) * measure_ticks
      [ 0, [ measure_ticks - step, (raw / step).round * step ].min ].max
    end

    def position_layout(left, right, event_xs, measure_ticks, step)
      width = right - left
      default_left = [ 12.0, [ 6.0, width * POSITION_LEFT_MARGIN_RATIO ].max ].min
      default_right = [ 4.0, [ 2.0, width * POSITION_RIGHT_MARGIN_RATIO ].max ].min
      default = { left_margin: default_left, right_margin: default_right, usable: [ 1.0, width - default_left - default_right ].max }
      if measure_ticks == 768 && event_xs.length == 1 && event_xs.first - left <= width * 0.2
        return { left_margin: event_xs.first - left, right_margin: 0, usable: width }
      end
      return default if event_xs.length < 2

      best = nil
      max_left = (width * 0.8 * 2).round
      gaps = event_xs.sort.each_cons(2).map { |first, second| second - first }.select { |gap| gap > 1.5 }
      spacing = gaps.min
      if measure_ticks == 768 && spacing && event_xs.first - left <= spacing * 1.5
        usable = spacing * measure_ticks / step
        return { left_margin: event_xs.first - left, right_margin: width - (event_xs.first - left) - usable, usable: usable }
      end
      (0..max_left).each do |left_units|
        left_margin = left_units / 2.0
        max_right = (width * 0.2 * 2).round
        (0..max_right).each do |right_units|
          right_margin = right_units / 2.0
          usable = [ 1.0, width - left_margin - right_margin ].max
          error = event_xs.sum do |x|
            raw = ((x - left - left_margin) / usable) * measure_ticks
            quantized = (raw / step).round * step
            quantized = [ 0, [ measure_ticks - step, quantized ].min ].max
            (raw - quantized)**2
          end
          candidate = [ error, left_margin + right_margin, left_margin, right_margin, usable ]
          best = candidate if best.nil? || (candidate[0, 2] <=> best[0, 2]) == -1
        end
      end

      if spacing && measure_ticks == 768
        inferred_usable_values = [
          spacing * measure_ticks / step,
          spacing * measure_ticks / step / 2.0,
          spacing * measure_ticks / step * 2.0
        ]
        min_left = (-width * 0.5 * 2).floor
        inferred_usable_values.each do |usable|
          (min_left..max_left).each do |left_units|
          left_margin = left_units / 2.0
          error = event_xs.sum do |x|
            raw = ((x - left - left_margin) / usable) * measure_ticks
            quantized = (raw / step).round * step
            quantized = [ 0, [ measure_ticks - step, quantized ].min ].max
            (raw - quantized)**2
          end
          candidate = [ error, 0, left_margin, width - left_margin - usable, usable ]
          best = candidate if (candidate[0, 2] <=> best[0, 2]) == -1
          end
        end
      end

      regular_spacing = measure_ticks <= 512 && gaps.length >= 2 && (gaps.max - gaps.min).abs <= 1.0 && event_xs.min - left <= spacing * 1.5
      if regular_spacing
        usable = spacing * measure_ticks / step
        (0..max_left).each do |left_units|
          left_margin = left_units / 2.0
          error = event_xs.sum do |x|
            raw = ((x - left - left_margin) / usable) * measure_ticks
            quantized = (raw / step).round * step
            quantized = [ 0, [ measure_ticks - step, quantized ].min ].max
            (raw - quantized)**2
          end
          candidate = [ error, 0, left_margin, width - left_margin - usable, usable ]
          best = candidate if (candidate[0, 2] <=> best[0, 2]) == -1
        end
      end

      # If the first event is visibly close to the barline and the best fit
      # chooses no left margin, the quantizer can turn that event into a false
      # leading rest. Anchor the first event to the barline and use the rest
      # of the printed measure for the timing grid.
      first_offset = event_xs.min - left
      if best[2] <= 1.0 && first_offset <= width * 0.15
        { left_margin: first_offset, right_margin: 0.0, usable: width - first_offset }
      else
        { left_margin: best[2], right_margin: best[3], usable: best[4] }
      end
    end

    def pdf_measure_ticks(time_signature)
      (MEASURE_TICKS * time_signature.fetch(:numerator, 4).to_f / time_signature.fetch(:denominator, 4)).round
    end

    def header(texts)
      top = texts.select { |item| item[:y] > 700 }
      title = top.sort_by { |item| -item[:y] }.find do |item|
        value = item[:text].downcase
        !value.match?(/\A\d+\z/) && !value.include?("tuning") && !value.include?("capo") &&
          !value.include?("brainjo") && !value.include?("arranged") && !value.include?("clawhammerbanjo")
      end
      header = top.sort_by { |item| item[:x] }.map { |item| item[:text] }.join(" ")
      match = header.match(/(?:\A|[\s(])([a-gA-G][a-gA-G#b♭]{4,})(?=\s|\)|,|\z)/)
      subtitle = top.sort_by { |item| -item[:y] }.find do |item|
        item != title && item[:x] < 500 && item[:text].match?(/\b(?:tuning|capo|brainjo|level)\b/i)
      end
      arranger = top.select { |item| item[:text].match?(/arranged|clawhammerbanjo|\.net/i) }
        .sort_by { |item| -item[:y] }.map { |item| item[:text] }.join(" ")
      { title: title ? title[:text] : "", tuning: match ? match[1] : "", subtitle: subtitle ? subtitle[:text] : "", arranger: arranger }
    end

    def staff_tuning_label(system)
      first_bar = system[:bars].first
      return "" unless first_bar

      row_positions = 5.times.map { |index| system[:bottom] - index * (system[:bottom] - system[:top]) / 4.0 }
      candidates = system[:texts].select do |item|
        item[:x].between?(first_bar - 2, first_bar + 30) &&
          item[:y].between?(system[:top] - 5, system[:bottom] + 3) &&
          item[:text].match?(/\A[A-Ga-g](?:#|b|♭)?\z/)
      end
      labels = row_positions.filter_map do |row_y|
        candidate = candidates.min_by { |item| (item[:y] - row_y).abs }
        candidate[:text] if candidate && (candidate[:y] - row_y).abs <= 5
      end
      return "" unless labels.length == 5

      tokens = labels.reverse
      [ tokens.first.downcase, *tokens.drop(1).map(&:upcase) ].join
    end

    def filename_without_extension(filename)
      base = filename.to_s.split(/[\\\/]/).last.to_s
      base.sub(/\.[^.]*\z/, "")
    end

    def unique_sorted(values, tolerance = 2.0)
      values.sort.each_with_object([]) do |value, result|
        result << value if result.empty? || (value - result.last).abs > tolerance
      end
    end

    # Like unique_sorted, but a value is merged when it is within tolerance of
    # the previous raw value (greedy chaining) rather than the kept
    # representative. This fully collapses multi-stroke barline clusters whose
    # total width exceeds tolerance even though consecutive strokes do not.
    def chained_unique_sorted(values, tolerance)
      result = []
      previous = nil
      values.sort.each do |value|
        if result.empty? || (value - previous).abs > tolerance
          result << value
        end
        previous = value
      end
      result
    end
  end
end
