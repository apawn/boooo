import Foundation
import PDFKit
import Vision
import AppKit
let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!
let a = Int(CommandLine.arguments[2])!, b = Int(CommandLine.arguments[3])!
for i in a..<min(b,doc.pageCount) {
 autoreleasepool {
  let page = doc.page(at:i)!
  let img = page.thumbnail(of:NSSize(width:1500,height:2100),for:.mediaBox)
  var rect=CGRect(origin:.zero,size:img.size)
  guard let cg=img.cgImage(forProposedRect:&rect,context:nil,hints:nil) else{return}
  let req=VNRecognizeTextRequest();req.recognitionLevel = .accurate;req.recognitionLanguages=["zh-Hant","zh-Hans","en-US"];req.usesLanguageCorrection=true
  do {try VNImageRequestHandler(cgImage:cg,options:[:]).perform([req]); print("\n===PDF PAGE \(i+1)===\n" + (req.results ?? []).compactMap{$0.topCandidates(1).first?.string}.joined(separator:"\n"));fflush(stdout)}catch {print(error)}
 }
}
